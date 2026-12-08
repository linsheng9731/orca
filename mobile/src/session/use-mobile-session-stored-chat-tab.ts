import { useEffect, useState } from 'react'
import { useLocalSearchParams } from 'expo-router'
import { BOT_ITEMS_OPEN_PANE_KEY } from '../bots/bot-items-page-host'
import { firstParam } from '../navigation/route-param-reader'
import { usePageBridgeClient } from '../transport/connection/client-context.web'
import { activeSessionTabOf } from './tabs/active-session-tab'
import { notificationPaneTab } from './tabs/notification-pane-tab'
import {
  peekStoredChatTranscript,
  readStoredChatTranscript,
  storedTabChatTranscriptIdentity
} from './native-chat/transcript/persistence/mobile-native-chat-transcript-store'
import type { MobileSessionKeyboardStateModel } from '../terminal/session/input-controls/use-mobile-session-keyboard-state'

/**
 * A relaunch opens on the chat the stored strip had active when the phone holds a copy of it, until the
 * host's first snapshot picks the tab. Other tabs wait for that snapshot, so the body says connecting or offline.
 */
export function useMobileSessionStoredChatTab(scope: MobileSessionKeyboardStateModel): void {
  const {
    hostId,
    worktreeId,
    connState,
    sessionTabs,
    activeSessionTabId,
    activeSessionTabIdRef,
    activeSessionTabTypeRef,
    appliedSnapshotMarkerRef,
    pendingSelectionRef,
    setActiveSessionTabId,
    nativeChatTranscriptIsLocalReadable,
    nativeChatController: { sessionViewReady, isTabChatView }
  } = scope
  // A notification or agent-row tap names its own pane: restore that exact cached chat tab when known.
  const client = usePageBridgeClient()
  const urlPaneKey = firstParam(useLocalSearchParams<{ paneKey?: string | string[] }>().paneKey)
  const [targetPaneKey] = useState<string | null>(() => {
    const raw = client.getShellSession()?.route?.params?.paneKey ?? urlPaneKey
    return typeof raw === 'string' && raw.length > 0 ? raw : null
  })
  const storedActiveTab =
    activeSessionTabId === null && sessionViewReady
      ? targetPaneKey === null
        ? activeSessionTabOf(sessionTabs)
        : targetPaneKey === BOT_ITEMS_OPEN_PANE_KEY
          ? null
          : (notificationPaneTab(sessionTabs, targetPaneKey) ?? null)
      : null
  const storedChat =
    storedActiveTab &&
    (storedActiveTab.type === 'agent-session' || isTabChatView(storedActiveTab.id))
      ? storedTabChatTranscriptIdentity(
          hostId,
          worktreeId,
          storedActiveTab,
          nativeChatTranscriptIsLocalReadable
        )
      : null
  const storedChatTabId = storedChat ? storedActiveTab?.id : undefined
  const storedChatTabType = storedChat ? storedActiveTab?.type : undefined
  // While online, an already-known agent-session tab can mount immediately to start subscribing in parallel with tab inventory.
  const openOnlineWithoutCopy = connState === 'connected' && storedChatTabType === 'agent-session'
  useEffect(() => {
    if (!storedChat || !storedChatTabId || !storedChatTabType) {
      return
    }
    let current = true
    const open = (held: unknown): void => {
      if (
        current &&
        (held || openOnlineWithoutCopy) &&
        appliedSnapshotMarkerRef.current.version === -1 &&
        pendingSelectionRef.current === null
      ) {
        activeSessionTabTypeRef.current = storedChatTabType
        activeSessionTabIdRef.current = storedChatTabId
        setActiveSessionTabId(storedChatTabId)
      }
    }
    const held = peekStoredChatTranscript(storedChat)
    if (held === undefined) {
      void readStoredChatTranscript(storedChat).then(open)
    } else {
      open(held)
    }
    return () => {
      current = false
    }
  }, [
    activeSessionTabIdRef,
    activeSessionTabTypeRef,
    appliedSnapshotMarkerRef,
    openOnlineWithoutCopy,
    pendingSelectionRef,
    setActiveSessionTabId,
    storedChat,
    storedChatTabId,
    storedChatTabType
  ])
}
