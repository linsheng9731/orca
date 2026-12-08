import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import {
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  type PressableProps,
  type ScrollViewInstance,
  type StyleProp,
  type ViewStyle
} from 'react-native'
import {
  ChevronLeft,
  ChevronRight,
  Clipboard,
  Delete,
  GamepadDirectional,
  History,
  ListTree,
  type LucideIcon
} from 'lucide-react-native'
import { triggerMediumImpact } from '../../../platform/haptics/haptics'
import { useKeyboardPersistingTaps } from '../../../platform/keyboard/keyboard-persisting-taps'
import { useMobileTranslation } from '../../../i18n/use-mobile-translation'
import { useThemedStyles } from '../../../theme/themed-styles'
import { useMobileColors } from '../../../theme/use-mobile-color-scheme'
import type { MobileSessionController } from '../../../session/use-mobile-session-controller'
import type { TerminalAccessoryKey } from '../../key-input/terminal-accessory-keys'
import {
  TERMINAL_ACCESSORY_KEY_DEFINITIONS,
  terminalAccessoryKeyAccessibilityLabel
} from '../../key-input/terminal-key-definitions'
import {
  resolveTerminalToolbarItems,
  type TerminalToolbarActionId,
  type TerminalToolbarItem,
  type TerminalToolbarModifierId
} from '../../key-input/terminal-toolbar-items'
import {
  DEFAULT_DIRECTION_PAD_PLACEMENT,
  loadTerminalDirectionPadPlacement,
  saveTerminalDirectionPadPlacement,
  type TerminalDirectionPadPlacement
} from '../../key-input/terminal-direction-pad-placement'
import type {
  AgentSmartKey,
  AgentSmartKeySet
} from '../../../../../src/shared/terminal/input/agent-smart-keys'
import { MobileSessionSmartKeys } from './MobileSessionSmartKeys'
import { MobileTerminalDirectionPad } from './MobileTerminalDirectionPad'
import { MobileTerminalHistorySheet } from './MobileTerminalHistorySheet'
import {
  isActiveTerminalBracketedPaste,
  sendTerminalHistoryText
} from './send-terminal-history-text'
import {
  TOOLBAR_HEIGHT,
  TOOLBAR_LEADING_OFFSET,
  terminalToolbarStylesSheet
} from './terminal-toolbar-styles'
import { COMPOSER_CONTROL_SIZE } from '../../../components/composer-input/composer-input-styles'
import { agentKeysWidth, toolbarFillKeyIds, toolbarItemsWidth } from './terminal-toolbar-fill-keys'
import type { useTerminalKeyRowTouch } from './use-terminal-key-row-touch'

const BUILT_IN = new Map(TERMINAL_ACCESSORY_KEY_DEFINITIONS.map((key) => [key.id, key]))

const ACTION_ICONS: Record<TerminalToolbarActionId, LucideIcon> = {
  dpad: GamepadDirectional,
  shortcuts: ListTree,
  paste: Clipboard,
  history: History
}
const MODIFIER_LABELS: Record<TerminalToolbarModifierId, string> = { ctrl: 'Ctrl', alt: 'Alt' }

/**
 * The phone terminal's one control: a pill of keys and actions in the user's order, with the mic and
 * keyboard pinned at its end. Typing goes straight into the terminal; there is no visible field.
 */
export function MobileTerminalToolbar({
  controller,
  touch,
  scrollRef,
  pressProps,
  shortcutsOpen,
  onShortcuts,
  trailing,
  status,
  statusShown,
  width,
  maxPadBottom,
  smartKeys,
  onSmartKey
}: {
  controller: MobileSessionController
  touch: ReturnType<typeof useTerminalKeyRowTouch>
  scrollRef: RefObject<ScrollViewInstance | null>
  /** A built-in key's press handling: fires on release, ⌫ and arrows repeat while held. */
  pressProps: (key: TerminalAccessoryKey) => PressableProps
  shortcutsOpen: boolean
  onShortcuts: () => void
  /** The mic and keyboard keys. */
  trailing: ReactNode
  /** Dictation or upload status, shown over the items while `statusShown`. */
  status: ReactNode
  statusShown: boolean
  /** The dock's width, for the D-pad's bounds. */
  width: number
  /** How far above the toolbar the D-pad may float. */
  maxPadBottom: number
  /** The running agent's keys for its current state, after the user's items. */
  smartKeys: AgentSmartKeySet | null
  onSmartKey: (key: AgentSmartKey) => void
}) {
  const styles = useThemedStyles(terminalToolbarStylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const keepsKeyboard = useKeyboardPersistingTaps('always')
  const {
    canPaste,
    canSend,
    customKeys,
    dockKeys,
    handlePaste,
    handleAccessoryKey,
    setDeleteKeyTarget,
    toolbarItemIds
  } = controller
  const [padOpen, setPadOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [padAnchor, setPadAnchor] = useState<number | null>(null)
  // The room the items have, so spare room can take a few more keys.
  const [viewportWidth, setViewportWidth] = useState(0)
  const [contentWidth, setContentWidth] = useState(0)
  const [scrollX, setScrollX] = useState(0)
  const itemsWrapDomRef = useRef<HTMLElement | null>(null)
  const leftNudgeDomRef = useRef<HTMLElement | null>(null)
  const rightNudgeDomRef = useRef<HTMLElement | null>(null)
  const pendingNudgeFocusRef = useRef<'left' | 'right' | null>(null)
  const isWebOverflow = Platform.OS === 'web' && viewportWidth > 0 && contentWidth > viewportWidth + 2
  const canScrollLeft = isWebOverflow && scrollX > 2
  const canScrollRight = isWebOverflow && scrollX + viewportWidth < contentWidth - 2
  const useIsomorphicLayoutEffect = Platform.OS === 'web' ? useLayoutEffect : useEffect
  useIsomorphicLayoutEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      return
    }
    const targetSide = pendingNudgeFocusRef.current
    if (!targetSide) {
      return
    }
    pendingNudgeFocusRef.current = null
    const opposite = targetSide === 'left' ? leftNudgeDomRef.current : rightNudgeDomRef.current
    if (
      opposite?.isConnected &&
      opposite.getAttribute('aria-disabled') !== 'true' &&
      !(opposite as HTMLButtonElement).disabled
    ) {
      opposite.focus()
      return
    }
    const fallbackKey = itemsWrapDomRef.current?.querySelector<HTMLElement>(
      '[role="button"]:not([aria-disabled="true"])'
    )
    fallbackKey?.focus()
  }, [canScrollLeft, canScrollRight])

  useEffect(() => {
    if (Platform.OS !== 'web') {
      return undefined
    }
    const wrap = itemsWrapDomRef.current
    if (!wrap) {
      return undefined
    }
    const findScroller = (): HTMLElement | null => {
      const candidates = [wrap, ...Array.from(wrap.querySelectorAll<HTMLElement>('*'))]
      return candidates.find((el) => el.scrollWidth > el.clientWidth + 1) ?? null
    }
    // Override React Native Web's ScrollView scrollbar-hiding class so desktop users can drag the horizontal scrollbar.
    const scroller = findScroller()
    if (scroller) {
      if (isWebOverflow) {
        scroller.setAttribute('data-orca-show-scrollbar', 'true')
      } else {
        scroller.removeAttribute('data-orca-show-scrollbar')
      }
    }
    const onWheel = (event: WheelEvent) => {
      const targetScroller = findScroller()
      if (!targetScroller) {
        return
      }
      if (Math.abs(event.deltaY) > Math.abs(event.deltaX) && event.deltaY !== 0) {
        targetScroller.scrollLeft += event.deltaY
        setScrollX(targetScroller.scrollLeft)
        event.preventDefault()
      }
    }
    wrap.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      scroller?.removeAttribute('data-orca-show-scrollbar')
      wrap.removeEventListener('wheel', onWheel)
    }
  }, [viewportWidth, contentWidth, isWebOverflow])

  const nudgeScroll = (delta: number) => {
    const maxScroll = Math.max(0, contentWidth - viewportWidth)
    const nextX = Math.max(0, Math.min(maxScroll, scrollX + delta))
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const hittingLeftEnd = delta < 0 && nextX <= 2
      const hittingRightEnd = delta > 0 && nextX + viewportWidth >= contentWidth - 2
      if (hittingLeftEnd || hittingRightEnd) {
        const activeBtn = delta > 0 ? rightNudgeDomRef.current : leftNudgeDomRef.current
        const oppositeBtn = delta > 0 ? leftNudgeDomRef.current : rightNudgeDomRef.current
        if (
          document.activeElement === activeBtn ||
          document.activeElement === document.body ||
          document.activeElement === document.documentElement
        ) {
          if (
            oppositeBtn?.isConnected &&
            oppositeBtn.getAttribute('aria-disabled') !== 'true' &&
            !(oppositeBtn as HTMLButtonElement).disabled
          ) {
            oppositeBtn.focus()
          }
          pendingNudgeFocusRef.current = delta > 0 ? 'left' : 'right'
        }
      }
    }
    scrollRef.current?.scrollTo({ x: nextX, animated: true })
    setScrollX(nextX)
  }
  const [placement, setPlacement] = useState<TerminalDirectionPadPlacement>(
    DEFAULT_DIRECTION_PAD_PLACEMENT
  )
  // A drag or lock that lands before the saved placement is read is newer than it.
  const placementEditedRef = useRef(false)
  useEffect(() => {
    let stale = false
    void loadTerminalDirectionPadPlacement().then((loaded) => {
      if (!stale && !placementEditedRef.current) {
        setPlacement(loaded)
      }
    })
    return () => {
      stale = true
    }
  }, [])
  const customById = new Map(customKeys.map((key) => [key.id, key]))
  const items = resolveTerminalToolbarItems(toolbarItemIds, new Set(customById.keys()))
  const padShown = padOpen && items.some((item) => item.id === 'dpad')
  // Spare room before the mic: the agent's keys when they fit whole, else extra keys that do;
  // the agent's keys are always in Shortcuts.
  const room = viewportWidth - toolbarItemsWidth(items, customById)
  // Closing the pad unmounts its keys without onPressOut, so a held arrow or ⌫ stops here.
  const { cancelAccessoryRepeat } = controller
  useEffect(() => (padShown ? cancelAccessoryRepeat : undefined), [padShown, cancelAccessoryRepeat])
  const agentKeysShown = smartKeys !== null && agentKeysWidth(smartKeys, t) <= room
  const fillKeyIds = agentKeysShown
    ? []
    : toolbarFillKeyIds(room, new Set(items.map((item) => item.id)))
  // Same for a held fill key that a narrower toolbar drops.
  const fillKeysShown = fillKeyIds.join(',')
  useEffect(() => cancelAccessoryRepeat, [fillKeysShown, cancelAccessoryRepeat])

  const itemStyle =
    (extra: StyleProp<ViewStyle> = null, off = !canSend) =>
    ({ pressed }: { pressed: boolean }) => [
      styles.item,
      extra,
      pressed && styles.pressed,
      off && styles.disabled
    ]
  const icon = (Icon: LucideIcon) => <Icon size={20} color={colors.textPrimary} strokeWidth={2} />
  const label = (text: string, armed = false) => (
    <Text style={[styles.itemText, armed && styles.itemTextArmed]} numberOfLines={1}>
      {text}
    </Text>
  )

  const action = (id: TerminalToolbarActionId) => {
    const open = (id === 'dpad' && padShown) || (id === 'shortcuts' && shortcutsOpen)
    // History pastes its entry, so it waits for a connection like Paste does.
    const off = id === 'paste' ? !canSend || !canPaste : !canSend
    const labels: Record<TerminalToolbarActionId, string> = {
      dpad: t('session.terminalToolbar.directionPad', 'D-pad'),
      shortcuts: t('session.terminalToolbar.shortcuts', 'Shortcuts'),
      paste: t('session.accessoryKeys.pasteFromClipboard', 'Paste from clipboard'),
      history: t('session.terminalToolbar.history', 'History')
    }
    const run: Record<TerminalToolbarActionId, () => void> = {
      dpad: () => setPadOpen((value) => !value),
      shortcuts: onShortcuts,
      paste: () => void handlePaste(),
      history: () => setHistoryOpen(true)
    }
    return (
      <Pressable
        key={id}
        style={itemStyle(open && styles.itemOpen, off)}
        disabled={off}
        onLayout={
          id === 'dpad'
            ? (event) =>
                setPadAnchor(
                  TOOLBAR_LEADING_OFFSET +
                    event.nativeEvent.layout.x +
                    event.nativeEvent.layout.width / 2
                )
            : undefined
        }
        onPressIn={() => touch.arm(id)}
        onPress={(event) => touch.fire(id, event, run[id])}
        accessibilityRole="button"
        accessibilityLabel={labels[id]}
        aria-expanded={id === 'dpad' || id === 'shortcuts' ? open : undefined}
      >
        {icon(ACTION_ICONS[id])}
      </Pressable>
    )
  }

  // Tap holds it for the next key, double tap locks it, long press opens the shortcuts.
  const modifier = (id: TerminalToolbarModifierId) => {
    const latch = dockKeys.modifiers[id]
    const armed = latch !== 'off'
    const touchId = `latch:${id}`
    return (
      <Pressable
        key={id}
        style={itemStyle(armed && styles.itemArmed)}
        disabled={!canSend}
        onPressIn={() => touch.arm(touchId)}
        onPress={(event) => touch.fire(touchId, event, () => dockKeys.tapModifier(id))}
        onLongPress={() => {
          if (touch.stillArmed(touchId)) {
            triggerMediumImpact()
            onShortcuts()
          }
        }}
        delayLongPress={400}
        accessibilityRole="button"
        accessibilityLabel={
          id === 'ctrl'
            ? t('session.accessoryKeys.control', 'Control')
            : t('session.accessoryKeys.alt', 'Alt')
        }
        accessibilityState={{ selected: armed }}
        aria-valuetext={
          latch === 'locked'
            ? t('session.accessoryKeys.latchLocked', 'Locked')
            : latch === 'once'
              ? t('session.accessoryKeys.latchOnce', 'For the next key')
              : undefined
        }
        accessibilityHint={t(
          'session.terminalToolbar.modifierHint',
          'Double tap to lock. Long press for shortcuts.'
        )}
      >
        {label(MODIFIER_LABELS[id], armed)}
        {latch === 'locked' ? <View style={styles.lockBar} /> : null}
      </Pressable>
    )
  }

  const builtInKey = (id: string) => {
    const key = BUILT_IN.get(id)
    if (!key) {
      return null
    }
    return (
      <Pressable
        key={id}
        style={itemStyle()}
        {...pressProps(key)}
        accessibilityRole="button"
        accessibilityLabel={terminalAccessoryKeyAccessibilityLabel(key, t) ?? key.label}
      >
        {id === 'backspace' ? icon(Delete) : label(key.label)}
      </Pressable>
    )
  }

  const customKey = (item: Extract<TerminalToolbarItem, { kind: 'custom' }>) => {
    const key = customById.get(item.customId)
    if (!key) {
      return null
    }
    return (
      <Pressable
        key={item.id}
        style={itemStyle()}
        disabled={!canSend}
        onPressIn={() => touch.arm(item.id)}
        onPress={(event) =>
          touch.fire(item.id, event, () => void handleAccessoryKey({ bytes: key.bytes }))
        }
        onLongPress={() => {
          if (touch.stillArmed(item.id)) {
            triggerMediumImpact()
            setDeleteKeyTarget(key)
          }
        }}
        delayLongPress={400}
        accessibilityRole="button"
        accessibilityLabel={t('session.accessoryKeys.sendKey', 'Send {{label}}', {
          label: key.label
        })}
      >
        <Text style={[styles.itemText, styles.customItemText]} numberOfLines={1}>
          {key.label}
        </Text>
      </Pressable>
    )
  }

  const render = (item: TerminalToolbarItem) => {
    switch (item.kind) {
      case 'action':
        return action(item.id)
      case 'modifier':
        return modifier(item.id)
      case 'key':
        return builtInKey(item.id)
      case 'custom':
        return customKey(item)
    }
  }

  const persistPlacement = (next: TerminalDirectionPadPlacement, settled: boolean) => {
    placementEditedRef.current = true
    setPlacement(next)
    if (settled) {
      void saveTerminalDirectionPadPlacement(next).catch(() => {})
    }
  }

  return (
    <View>
      {padShown && padAnchor !== null ? (
        <MobileTerminalDirectionPad
          placement={placement}
          anchorCenter={padAnchor}
          width={width}
          maxBottom={maxPadBottom}
          pressProps={pressProps}
          onPlacementChange={persistPlacement}
        />
      ) : null}
      <View
        ref={keepsKeyboard}
        style={[styles.pill, isWebOverflow && { height: TOOLBAR_HEIGHT + 8 }]}
        {...touch.rowTouchHandlers}
      >
        <View
          ref={
            Platform.OS === 'web'
              ? (node) => {
                  itemsWrapDomRef.current = node as unknown as HTMLElement | null
                }
              : undefined
          }
          style={[
            styles.items,
            isWebOverflow && {
              flexDirection: 'row',
              alignItems: 'center',
              height: COMPOSER_CONTROL_SIZE + 8
            }
          ]}
        >
          {isWebOverflow ? (
            <Pressable
              style={({ pressed }) => [
                {
                  width: 24,
                  height: 30,
                  borderRadius: 6,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: canScrollLeft ? (pressed ? 0.6 : 1) : 0.3
                }
              ]}
              disabled={!canScrollLeft}
              ref={
                Platform.OS === 'web'
                  ? (node) => {
                      leftNudgeDomRef.current = node as unknown as HTMLElement | null
                    }
                  : undefined
              }
              onPress={() => nudgeScroll(-Math.max(120, Math.round(viewportWidth * 0.7)))}
              accessibilityRole="button"
              accessibilityLabel={t('session.terminalToolbar.scrollKeysLeft', 'Scroll keys left')}
            >
              <ChevronLeft size={16} color={colors.textPrimary} strokeWidth={2.2} />
            </Pressable>
          ) : null}
          <ScrollView
            ref={scrollRef}
            horizontal
            onLayout={(event) => setViewportWidth(event.nativeEvent.layout.width)}
            onContentSizeChange={(w) => setContentWidth(w)}
            style={[isWebOverflow && { flex: 1 }, statusShown && styles.hiddenItems]}
            pointerEvents={statusShown ? 'none' : 'auto'}
            showsHorizontalScrollIndicator={Platform.OS === 'web'}
            contentContainerStyle={[styles.itemsContent, isWebOverflow && { paddingBottom: 2 }]}
            {...(Platform.OS === 'web' && isWebOverflow
              ? ({ dataSet: { orcaShowScrollbar: 'true' } } as object)
              : {})}
            // Why: default tap handling makes the first key tap dismiss the keyboard and get swallowed (#5106).
            keyboardShouldPersistTaps="always"
            onScroll={(event) => {
              if (Platform.OS === 'web') {
                setScrollX(event.nativeEvent.contentOffset.x)
              }
              touch.onScroll(event)
            }}
            scrollEventThrottle={16}
          >
            {items.map(render)}
            {smartKeys && agentKeysShown ? (
              <>
                <View style={styles.itemsDivider} />
                <MobileSessionSmartKeys
                  keySet={smartKeys}
                  disabled={!canSend}
                  groupStyle={styles.smartGroup}
                  keyStyle={styles.smartKey}
                  onPressIn={(key) => touch.arm(`smart:${key.id}`)}
                  onPress={(key, event) =>
                    touch.fire(`smart:${key.id}`, event, () => onSmartKey(key))
                  }
                />
              </>
            ) : (
              fillKeyIds.map(builtInKey)
            )}
          </ScrollView>
          {isWebOverflow ? (
            <Pressable
              style={({ pressed }) => [
                {
                  width: 24,
                  height: 30,
                  borderRadius: 6,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: canScrollRight ? (pressed ? 0.6 : 1) : 0.3
                }
              ]}
              disabled={!canScrollRight}
              ref={
                Platform.OS === 'web'
                  ? (node) => {
                      rightNudgeDomRef.current = node as unknown as HTMLElement | null
                    }
                  : undefined
              }
              onPress={() => nudgeScroll(Math.max(120, Math.round(viewportWidth * 0.7)))}
              accessibilityRole="button"
              accessibilityLabel={t('session.terminalToolbar.scrollKeysRight', 'Scroll keys right')}
            >
              <ChevronRight size={16} color={colors.textPrimary} strokeWidth={2.2} />
            </Pressable>
          ) : null}
          {statusShown ? (
            <View style={styles.status} pointerEvents="box-none">
              {status}
            </View>
          ) : null}
        </View>
        <View style={styles.trailing}>{trailing}</View>
      </View>
      <MobileTerminalHistorySheet
        visible={historyOpen}
        activeHandle={controller.activeHandle}
        canSend={canSend}
        isBracketedPaste={() => isActiveTerminalBracketedPaste(controller)}
        onClose={() => setHistoryOpen(false)}
        onSend={(text, options) => sendTerminalHistoryText(controller, text, options)}
      />
    </View>
  )
}
