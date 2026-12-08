import { useCallback } from 'react'
import { chatPaneKey } from '../../../src/shared/agent-session/view/chat-pane-address'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../src/shared/execution-host/execution-host'
import { useOpenMobileSession } from '../session/use-open-mobile-session'
import { useRpcClientContext } from '../transport/connection/client-context'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import { scopeRpcClientToExecutionHost } from '../worktree/execution-hosts/execution-host-scoped-rpc-client'
import { botHomeWorktreeId, ensureBotHomeChat, type HostBot } from './host-bots-read'
import { Alert } from 'react-native'
import { botItemPaneKey } from '../../../src/shared/bots/bot-notification-pane-keys'
import { translate } from '../i18n/mobile-i18n'
import { botItemLinkMissingLine, botLinkUnreachableLine } from './bot-link-copy'
import { linkedItemBot } from './bot-link-target'
import { getUiIntlLocale } from '../i18n/ui-intl-locale'
import { readBotItem } from './items/bot-item-operations'

/** Where a bot runs: the paired computer that reaches it, and the server it relays, if any. */
export type BotHomePlace = { pairedHostId: string; executionHost: ExecutionHostId }

/** The route to a computer: its paired host's client, scoped to the server it relays. */
export function botPlaceClient(paired: RpcClient, place: BotHomePlace): RpcClient {
  return place.executionHost === LOCAL_EXECUTION_HOST_ID
    ? paired
    : scopeRpcClientToExecutionHost(paired, place.executionHost)
}

type OpenBotHomeOptions = {
  homeDraft?: string
  current?: () => boolean
  item?: number
  /** The bots the computer lists, for an item another of them owns. */
  hostBots?: readonly HostBot[]
}

const BOT_HOME_CHAT_CACHE_MAX = 128
const BOT_HOME_CHAT_STORAGE_PREFIX = 'orca:bot-home-chat:'
const knownBotHomeChats = new Map<string, string>()

function botHomeChatCacheKey(place: BotHomePlace, botId: string): string {
  return `${place.pairedHostId}\0${place.executionHost}\0${botId}`
}

function readKnownBotHomeChat(place: BotHomePlace, botId: string): string | null {
  const key = botHomeChatCacheKey(place, botId)
  const mem = knownBotHomeChats.get(key)
  if (mem) {
    return mem
  }
  try {
    const stored = globalThis.sessionStorage?.getItem(BOT_HOME_CHAT_STORAGE_PREFIX + key)
    if (stored) {
      knownBotHomeChats.set(key, stored)
      return stored
    }
  } catch {
    // Ignore restricted storage contexts.
  }
  return null
}

function rememberBotHomeChat(place: BotHomePlace, botId: string, sessionId: string): void {
  const key = botHomeChatCacheKey(place, botId)
  knownBotHomeChats.delete(key)
  knownBotHomeChats.set(key, sessionId)
  while (knownBotHomeChats.size > BOT_HOME_CHAT_CACHE_MAX) {
    const oldest = knownBotHomeChats.keys().next().value
    if (oldest === undefined) {
      break
    }
    knownBotHomeChats.delete(oldest)
  }
  try {
    globalThis.sessionStorage?.setItem(BOT_HOME_CHAT_STORAGE_PREFIX + key, sessionId)
  } catch {
    // Ignore storage quota/privacy failures.
  }
}

/** Opens a bot's Home on its paired computer's screen, on its Home Chat whatever tab was last
 *  shown; the host starts that chat first, which never fails the open. `homeDraft` lands in that
 *  chat's composer. `item`: the bot's item with that number opens on its page instead. `current`
 *  false by the time the host answers drops the open. `standalone` opens it in place of that
 *  computer's list, for Home, whose bot lists span computers. */
export function useOpenBotHome({ standalone = false } = {}): (
  place: BotHomePlace,
  bot: HostBot,
  options?: OpenBotHomeOptions
) => void {
  const openMobileSession = useOpenMobileSession()
  const clients = useRpcClientContext()
  return useCallback(
    (place: BotHomePlace, bot: HostBot, options: OpenBotHomeOptions = {}) => {
      const { homeDraft, current, item, hostBots = [] } = options
      const openHome = (homeChatId?: string | null, itemUid?: string, home: HostBot = bot) =>
        openMobileSession({
          hostId: place.pairedHostId,
          worktreeId: botHomeWorktreeId(home),
          name: home.name,
          ...(itemUid
            ? { paneKey: botItemPaneKey(itemUid) }
            : homeChatId
              ? { paneKey: chatPaneKey(homeChatId) }
              : {}),
          standalone,
          ...(homeDraft ? { homeDraft } : {}),
          ...(place.executionHost === LOCAL_EXECUTION_HOST_ID
            ? {}
            : { executionHost: place.executionHost })
        })
      const client = clients
        .getAllClients()
        .find((entry) => entry.hostId === place.pairedHostId)?.client
      if (!client) {
        // An item is read on its computer; Home Chat would be the wrong place to land.
        if (item !== undefined) {
          Alert.alert(botLinkUnreachableLine(translate, [], getUiIntlLocale()))
          return
        }
        openHome()
        return
      }
      const scoped = botPlaceClient(client, place)
      if (item !== undefined) {
        // The host reads an item by the number its agent linked.
        void readBotItem(scoped, String(item), { newest: true }).then((read) => {
          if (current?.() === false) {
            return
          }
          if (read.kind !== 'read') {
            // Only the computer's answer that it has no such item says so; anything else is reach.
            Alert.alert(
              read.notFound
                ? botItemLinkMissingLine(translate)
                : botLinkUnreachableLine(translate, [], getUiIntlLocale())
            )
            return
          }
          const { uid, owner } = read.value.item
          openHome(null, uid, linkedItemBot(bot, owner.botId, hostBots))
        })
        return
      }
      const cachedSessionId = readKnownBotHomeChat(place, bot.id)
      if (cachedSessionId) {
        // Navigate immediately on repeat opens; keep ensureBotHomeChat in the background to wake/refresh the session id.
        openHome(cachedSessionId)
        void ensureBotHomeChat(scoped, bot.id).then(({ sessionId }) => {
          if (sessionId) {
            rememberBotHomeChat(place, bot.id, sessionId)
          }
        })
        return
      }
      void ensureBotHomeChat(scoped, bot.id).then(({ sessionId }) => {
        if (sessionId) {
          rememberBotHomeChat(place, bot.id, sessionId)
        }
        if (current?.() !== false) {
          openHome(sessionId)
        }
      })
    },
    [clients, openMobileSession, standalone]
  )
}
