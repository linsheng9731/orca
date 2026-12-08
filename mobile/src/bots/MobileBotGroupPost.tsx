import type { BotGroupRoomRow } from '../../../src/shared/bots/bot-group-room-order'
// One post in a group room: the owner's message or a member's request line, the turns it started, and
// its questions to bots on paired computers.
import { useContext, useMemo } from 'react'
import { Pressable, View } from 'react-native'
import { Quote } from 'lucide-react-native'
import { botGroupOwnerMessageBlocks } from '../../../src/shared/bots/bot-group'
import type { NativeChatMessage } from '../../../src/shared/native-chat/native-chat-types'
import { nativeChatMessageCopyText } from '../../../src/shared/native-chat/transcript/messages/native-chat-message-copy-text'
import { stripSentImagePromptMarkers } from '../../../src/shared/native-chat/transcript/images/native-chat-sent-image-prompt-markers'
import { MobileNativeChatMessage } from '../session/native-chat/transcript/messages/MobileNativeChatMessage'
import { MobileNativeChatMessageTime } from '../session/native-chat/transcript/messages/MobileNativeChatMessageTime'
import { stylesSheet as messageStylesSheet } from '../session/native-chat/transcript/messages/mobile-native-chat-message-styles'
import {
  consumeSelectedChatQuoteText,
  KEEP_QUOTE_SELECTION_PROPS,
  MobileNativeChatQuoteContext
} from '../session/native-chat/composer/quotes/mobile-native-chat-quote-context'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { useMobileColors } from '../theme/use-mobile-color-scheme'
import { pressedStyle, spacing } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import { MobileBotGroupPeerRequestLine } from './MobileBotGroupPeerRequestLine'
import { MobileBotGroupRemoteAsk } from './MobileBotGroupRemoteAsk'
import { MobileBotGroupTurn, type MobileBotGroupSession } from './MobileBotGroupTurns'

export function MobileBotGroupPost({
  message,
  client,
  botFolderById,
  sessions,
  fontScale,
  onStop,
  onReply
}: {
  message: BotGroupRoomRow
  client: RpcClient
  botFolderById: ReadonlyMap<string, string | undefined>
  sessions: ReadonlyMap<string, MobileBotGroupSession>
  fontScale: number
  onStop: (botId: string) => void
  onReply: (botId: string) => void
}) {
  const messageStyles = useThemedStyles(messageStylesSheet)
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const quoteText = useContext(MobileNativeChatQuoteContext)
  // Memoized on message alone so pinch-zoom fontScale steps never rescan text or rebuild blocks.
  const ownerMessage = useMemo<NativeChatMessage | null>(() => {
    if (message.author.kind !== 'owner') {
      return null
    }
    return {
      id: message.id,
      role: 'user',
      // The photos show under the words, so the [Image #N] the send wrote go, as on desktop.
      blocks: botGroupOwnerMessageBlocks({
        ...message,
        text: stripSentImagePromptMarkers(message.text, message.images?.length ?? 0)
      }),
      timestamp: message.createdAt,
      source: 'transcript',
      ...(message.automationRun ? { automationRun: message.automationRun } : {})
    }
  }, [message])
  const ownerCopyText = useMemo(
    () => (ownerMessage ? nativeChatMessageCopyText(ownerMessage) : ''),
    [ownerMessage]
  )
  return (
    <View>
      {message.detached ? null : ownerMessage ? (
        <>
          <MobileNativeChatMessage message={ownerMessage} fontScale={fontScale} withoutMeta />
          {/* A room is read later, so your own posts keep their time, as the bots' turns do. */}
          <View style={[messageStyles.meta, styles.ownerTime]}>
            {quoteText && ownerCopyText.length > 0 ? (
              <Pressable
                testID="message-quote-button"
                accessibilityRole="button"
                accessibilityLabel={t('chat.selectionQuote.action', 'Quote')}
                hitSlop={10}
                onPress={() => quoteText(consumeSelectedChatQuoteText() ?? ownerCopyText)}
                style={({ pressed }) => [styles.ownerQuoteButton, pressed && pressedStyle]}
                {...KEEP_QUOTE_SELECTION_PROPS}
              >
                <Quote size={14} color={colors.textMuted} />
              </Pressable>
            ) : null}
            <MobileNativeChatMessageTime timestamp={message.createdAt} fontScale={fontScale} />
          </View>
        </>
      ) : message.fromItems && message.turns.length === 1 ? null : (
        <MobileBotGroupPeerRequestLine message={message} fontScale={fontScale} />
      )}
      {message.turns.map((turn) => (
        <MobileBotGroupTurn
          key={turn.operationId}
          turn={turn}
          line={message.fromItems && message.turns.length === 1 ? message : undefined}
          detached={message.detached}
          client={client}
          folderId={botFolderById.get(turn.botId)}
          session={sessions.get(turn.sessionId)}
          fontScale={fontScale}
          onStop={() => onStop(turn.botId)}
          onReply={() => onReply(turn.botId)}
        />
      ))}
      {message.remoteAsks?.map((ask) => (
        <MobileBotGroupRemoteAsk key={ask.requestId} ask={ask} fontScale={fontScale} />
      ))}
    </View>
  )
}

const stylesSheet = themedStyleSheet(() => ({
  ownerTime: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    alignSelf: 'flex-end',
    paddingHorizontal: spacing.lg,
    marginTop: -spacing.xs
  },
  ownerQuoteButton: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center'
  }
}))
