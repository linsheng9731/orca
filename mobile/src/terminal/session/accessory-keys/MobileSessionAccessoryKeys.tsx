import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Platform,
  View,
  Text,
  ScrollView,
  Pressable,
  type GestureResponderEvent,
  type HostInstance,
  type ScrollViewInstance
} from 'react-native'
import { ChevronLeft, ChevronRight, ClipboardPaste, Ellipsis } from 'lucide-react-native'
import { createTerminalLiveAccessoryInput } from '../../live-input/terminal-live-accessory-input'
import { TERMINAL_ACCESSORY_REPEAT_DELAY_MS } from '../../key-input/terminal-accessory-repeat'
import {
  TERMINAL_ACCESSORY_KEY_DEFINITIONS,
  terminalAccessoryKeyAccessibilityLabel
} from '../../key-input/terminal-key-definitions'
import {
  TERMINAL_ARROW_HIT_SLOP,
  TERMINAL_KEY_HIT_SLOP,
  terminalDockStylesSheet
} from './terminal-dock-styles'
import { useMobileColors } from '../../../theme/use-mobile-color-scheme'
import { useThemedStyles } from '../../../theme/themed-styles'
import { useMobileTranslation } from '../../../i18n/use-mobile-translation'
import { useKeyboardPersistingTaps } from '../../../platform/keyboard/keyboard-persisting-taps'
import type { MobileSessionController } from '../../../session/use-mobile-session-controller'
import type { AgentSmartKey } from '../../../../../src/shared/terminal/input/agent-smart-keys'
import type { TerminalAccessoryKey } from '../../key-input/terminal-accessory-keys'
import { resolveMobileTerminalTabSmartKeys } from '../../../session/tabs/mobile-terminal-tab-agent'
import { MobileSessionSmartKeys } from './MobileSessionSmartKeys'
import { MobileSessionLatchKeys } from './MobileSessionLatchKeys'
import {
  isAccessibilityClick,
  useTerminalKeyRowTouch,
  type KeyRowTouch
} from './use-terminal-key-row-touch'
import { sendAgentSmartKey } from './send-agent-smart-key'
import { MobileSessionRowCustomKeys } from './MobileSessionRowCustomKeys'
import { useKeyboardButtonPresses } from './use-keyboard-button-presses'
import { useKeyboardHoldRelease } from './use-keyboard-hold-release'
import { MobileTerminalPhoneDockKeys } from './MobileTerminalPhoneDockKeys'
import { MobileTerminalToolbar } from './MobileTerminalToolbar'

type PreparedPress = ReturnType<MobileSessionController['prepareAccessoryPress']>

const BUILT_IN = new Map(TERMINAL_ACCESSORY_KEY_DEFINITIONS.map((key) => [key.id, key]))
const builtIn = (id: string): TerminalAccessoryKey => BUILT_IN.get(id)!
const LEADING_KEYS = [builtIn('escape'), builtIn('tab')]
const ARROW_KEYS = ['arrowUp', 'arrowDown', 'arrowLeft', 'arrowRight'].map(builtIn)
const BACKSPACE_KEY = builtIn('backspace')
const SENT_AT_KEYDOWN: PreparedPress = { tap: async () => false, hold: () => {} }

/**
 * `row`: the scrolling key row above the live input on tablets, then ⋯ for the rest.
 * `phoneBar`: the installed app's toolbar pill on a phone, in the user's order, with Shortcuts
 * opening the full keys above it.
 * `sheet`: the scrolling row inside ⋯ on the phone, without its own ⋯.
 */
export type TerminalAccessoryKeysVariant = 'row' | 'phoneBar' | 'sheet'

export function MobileSessionAccessoryKeys({
  controller,
  variant,
  onMoreKeys,
  dockHeight = null,
  onCollapseDock,
  toolbar
}: {
  controller: MobileSessionController
  variant: TerminalAccessoryKeysVariant
  onMoreKeys?: () => void
  /** The phone bar's open keys under it, and their height; null while closed. */
  dockHeight?: number | null
  onCollapseDock?: () => void
  /** The phone toolbar's mic and keyboard keys, dictation status and bounds. */
  toolbar?: {
    trailing: ReactNode
    status: ReactNode
    statusShown: boolean
    width: number
    maxPadBottom: number
  }
}) {
  const styles = useThemedStyles(terminalDockStylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const {
    canPaste,
    canSend,
    stopAccessoryRepeat,
    cancelAccessoryRepeat,
    prepareAccessoryPress,
    handlePaste,
    dockKeys,
    activeSessionTab,
    terminals,
    smartRailEnabled
  } = controller
  const accessoryPresses = useRef(new Map<string, PreparedPress>())
  const keyboardPresses = useKeyboardButtonPresses()
  const scrollRef = useRef<ScrollViewInstance>(null)
  const moreRef = useRef<HostInstance>(null)
  const latestSmartKeys = useMemo(
    () =>
      smartRailEnabled ? resolveMobileTerminalTabSmartKeys(activeSessionTab, terminals) : null,
    [smartRailEnabled, activeSessionTab, terminals]
  )
  const touch = useTerminalKeyRowTouch({
    scrollRef,
    latest: latestSmartKeys,
    cancelAccessoryRepeat
  })
  const smartKeys = touch.shown
  const keyboardHold = useKeyboardHoldRelease(stopAccessoryRepeat, keyboardPresses, touch.disarm)
  const keepsKeyboard = useKeyboardPersistingTaps('always')
  const [rowViewportWidth, setRowViewportWidth] = useState(0)
  const [rowContentWidth, setRowContentWidth] = useState(0)
  const [rowScrollX, setRowScrollX] = useState(0)
  const rowWrapDomRef = useRef<HTMLElement | null>(null)
  const leftNudgeDomRef = useRef<HTMLElement | null>(null)
  const rightNudgeDomRef = useRef<HTMLElement | null>(null)
  const pendingNudgeFocusRef = useRef<'left' | 'right' | null>(null)
  const isWebRowOverflow =
    Platform.OS === 'web' && rowViewportWidth > 0 && rowContentWidth > rowViewportWidth + 2
  const canScrollRowLeft = isWebRowOverflow && rowScrollX > 2
  const canScrollRowRight = isWebRowOverflow && rowScrollX + rowViewportWidth < rowContentWidth - 2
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
    const fallbackKey = rowWrapDomRef.current?.querySelector<HTMLElement>(
      '[role="button"]:not([aria-disabled="true"])'
    )
    fallbackKey?.focus()
  }, [canScrollRowLeft, canScrollRowRight])
  useEffect(() => {
    if (Platform.OS !== 'web' || Boolean(toolbar)) {
      return undefined
    }
    const wrap = rowWrapDomRef.current
    if (!wrap) {
      return undefined
    }
    const findScroller = (): HTMLElement | null => {
      const candidates = [wrap, ...Array.from(wrap.querySelectorAll<HTMLElement>('*'))]
      return candidates.find((el) => el.scrollWidth > el.clientWidth + 1) ?? null
    }
    const scroller = findScroller()
    if (scroller) {
      if (isWebRowOverflow) {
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
        setRowScrollX(targetScroller.scrollLeft)
        event.preventDefault()
      }
    }
    wrap.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      scroller?.removeAttribute('data-orca-show-scrollbar')
      wrap.removeEventListener('wheel', onWheel)
    }
  }, [toolbar, rowViewportWidth, rowContentWidth, isWebRowOverflow])
  const nudgeRowScroll = (delta: number) => {
    const maxScroll = Math.max(0, rowContentWidth - rowViewportWidth)
    const nextX = Math.max(0, Math.min(maxScroll, rowScrollX + delta))
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const hittingLeftEnd = delta < 0 && nextX <= 2
      const hittingRightEnd = delta > 0 && nextX + rowViewportWidth >= rowContentWidth - 2
      if (hittingLeftEnd || hittingRightEnd) {
        const activeBtn = delta > 0 ? rightNudgeDomRef.current : leftNudgeDomRef.current
        const oppositeBtn = delta > 0 ? leftNudgeDomRef.current : rightNudgeDomRef.current
        if (
          document.activeElement === activeBtn ||
          document.activeElement === document.body ||
          document.activeElement === document.documentElement
        ) {
          // Move focus away before React disables the active endpoint button so focus never strands on BODY.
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
    setRowScrollX(nextX)
  }
  // An unmounting Pressable never fires onPressOut, so a held key would outlive its row.
  useEffect(() => cancelAccessoryRepeat, [cancelAccessoryRepeat])
  const keyStyle = ({ pressed }: { pressed: boolean }) => [
    styles.key,
    pressed && styles.keyPressed,
    !canSend && styles.disabled
  ]
  const sendKeyLabel = (label: string) =>
    t('session.accessoryKeys.sendKey', 'Send {{label}}', { label })
  // Held Shift, Ctrl or Alt turn a key into its combo and are used up when it sends; keys that take none send as they are.
  const prepareBuiltInPress = (key: TerminalAccessoryKey): PreparedPress => {
    const chord = dockKeys.chordInput(key.id)
    const press = prepareAccessoryPress(chord ?? createTerminalLiveAccessoryInput(key))
    const takeChord = () => {
      if (chord) {
        dockKeys.takeModifiers()
      }
    }
    return {
      tap: () => {
        takeChord()
        return press.tap()
      },
      hold: (firstRepeatDelayMs) => {
        takeChord()
        press.hold(firstRepeatDelayMs)
      }
    }
  }
  const sendSmartKey = (key: AgentSmartKey) => sendAgentSmartKey(controller, key)
  // A key fires on release; ⌫ and the arrows repeat while held. The open keys pass their own touch.
  const builtInPressProps = (key: TerminalAccessoryKey, keyTouch: KeyRowTouch = touch) => ({
    disabled: !canSend,
    onPressIn: (event: GestureResponderEvent) => {
      keyTouch.arm(key.id)
      if (!key.repeatable) {
        return
      }
      const prepared = prepareBuiltInPress(key)
      accessoryPresses.current.set(key.id, prepared)
      keyboardHold.pressIn(key.id, event, () => accessoryPresses.current.delete(key.id))
      if (event.type === 'keydown') {
        if (variant === 'phoneBar' || Platform.OS === 'web') {
          keyboardPresses.start(key.id)
        }
        prepared.hold(TERMINAL_ACCESSORY_REPEAT_DELAY_MS)
      }
    },
    onPressOut: (event: GestureResponderEvent) => {
      if (key.repeatable) {
        keyboardHold.end(key.id, event)
      }
    },
    onPress: (event: GestureResponderEvent) => {
      // Accessibility clicks have no touch-down to prepare a sender. A phone bar key's keyboard press
      // sent at keydown, and its <button>'s clicks must not send again.
      const prepared = keyboardPresses.isActive(key.id)
        ? SENT_AT_KEYDOWN
        : (key.repeatable &&
            !isAccessibilityClick(event) &&
            accessoryPresses.current.get(key.id)) ||
          prepareBuiltInPress(key)
      accessoryPresses.current.delete(key.id)
      keyTouch.fire(key.id, event, () => void prepared.tap())
    },
    onLongPress: key.repeatable
      ? () => {
          if (keyTouch.stillArmed(key.id)) {
            keyboardHold.claim()
            accessoryPresses.current.get(key.id)?.hold()
          }
        }
      : undefined,
    delayLongPress: TERMINAL_ACCESSORY_REPEAT_DELAY_MS,
    // Native row held keys stay unroled; on desktop web expose button role so arrows and Backspace are actionable in AT.
    accessibilityRole: key.repeatable && Platform.OS !== 'web' ? undefined : ('button' as const),
    accessibilityLabel: terminalAccessoryKeyAccessibilityLabel(key, t) ?? sendKeyLabel(key.label)
  })
  const builtInKey = (key: TerminalAccessoryKey) => (
    <Pressable
      key={key.id}
      style={keyStyle}
      hitSlop={TERMINAL_KEY_HIT_SLOP}
      {...builtInPressProps(key)}
    >
      <Text style={styles.keyText}>{key.label}</Text>
    </Pressable>
  )
  if (variant === 'phoneBar') {
    const expanded = dockHeight !== null
    return (
      <>
        {/* Mounted only while open, above the toolbar, so assistive tech reads it before the pill. */}
        {expanded ? (
          <MobileTerminalPhoneDockKeys
            controller={controller}
            height={dockHeight}
            smartKeys={latestSmartKeys}
            preparePress={prepareBuiltInPress}
            keyboardPresses={keyboardPresses}
            keyboardHold={keyboardHold}
            sendSmartKey={sendSmartKey}
            moreRef={moreRef}
            onCollapse={onCollapseDock ?? (() => {})}
          />
        ) : null}
        <MobileTerminalToolbar
          controller={controller}
          touch={touch}
          scrollRef={scrollRef}
          pressProps={(key) => builtInPressProps(key)}
          shortcutsOpen={expanded}
          onShortcuts={onMoreKeys ?? (() => {})}
          trailing={toolbar?.trailing}
          status={toolbar?.status}
          statusShown={toolbar?.statusShown ?? false}
          width={toolbar?.width ?? 0}
          maxPadBottom={toolbar?.maxPadBottom ?? 0}
          smartKeys={smartKeys}
          onSmartKey={sendSmartKey}
        />
      </>
    )
  }
  return (
    <View
      ref={(node) => {
        keepsKeyboard(node)
        if (Platform.OS === 'web') {
          rowWrapDomRef.current = node as unknown as HTMLElement | null
        }
      }}
      style={[
        styles.keyRow,
        variant === 'sheet' && styles.sheetKeyRow,
        isWebRowOverflow && { height: 50 }
      ]}
      {...touch.rowTouchHandlers}
    >
      {isWebRowOverflow ? (
        <Pressable
          style={({ pressed }) => [
            {
              width: 24,
              height: 30,
              borderRadius: 6,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: canScrollRowLeft ? (pressed ? 0.6 : 1) : 0.3
            }
          ]}
          disabled={!canScrollRowLeft}
          ref={
            Platform.OS === 'web'
              ? (node) => {
                  leftNudgeDomRef.current = node as unknown as HTMLElement | null
                }
              : undefined
          }
          onPress={() => nudgeRowScroll(-Math.max(120, Math.round(rowViewportWidth * 0.7)))}
          accessibilityRole="button"
          accessibilityLabel={t('session.terminalToolbar.scrollKeysLeft', 'Scroll keys left')}
        >
          <ChevronLeft size={16} color={colors.textPrimary} strokeWidth={2.2} />
        </Pressable>
      ) : null}
      {/* Why: default tap handling makes the first key tap dismiss the keyboard and get swallowed (#5106). */}
      <ScrollView
        ref={scrollRef}
        style={[styles.keyScroll, isWebRowOverflow && { height: 48 }]}
        horizontal
        onLayout={(event) => setRowViewportWidth(event.nativeEvent.layout.width)}
        onContentSizeChange={(w) => setRowContentWidth(w)}
        showsHorizontalScrollIndicator={Platform.OS === 'web'}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.keyScrollContent,
          isWebRowOverflow && { paddingTop: 4, paddingBottom: 3 }
        ]}
        keyboardShouldPersistTaps="always"
        onScroll={(event) => {
          if (Platform.OS === 'web') {
            setRowScrollX(event.nativeEvent.contentOffset.x)
          }
          touch.onScroll(event)
        }}
        scrollEventThrottle={16}
      >
        {smartKeys ? (
          <MobileSessionSmartKeys
            keySet={smartKeys}
            disabled={!canSend}
            onPressIn={(key) => touch.arm(`smart:${key.id}`)}
            onPress={(key, event) => touch.fire(`smart:${key.id}`, event, () => sendSmartKey(key))}
          />
        ) : null}
        {LEADING_KEYS.map(builtInKey)}
        <MobileSessionLatchKeys
          modifiers={dockKeys.modifiers}
          disabled={!canSend}
          onPressIn={() => touch.arm('latch')}
          onPress={(modifier, event) =>
            touch.fire('latch', event, () => dockKeys.tapModifier(modifier))
          }
        />
        <View style={[styles.arrowCluster, !canSend && styles.disabled]}>
          {ARROW_KEYS.map((key, index) => (
            <Pressable
              key={key.id}
              style={({ pressed }) => [
                styles.arrowKey,
                index > 0 && styles.arrowKeyDivided,
                pressed && styles.arrowKeyPressed
              ]}
              hitSlop={{
                ...TERMINAL_ARROW_HIT_SLOP,
                left: index === 0 ? TERMINAL_KEY_HIT_SLOP.left : 0,
                right: index === ARROW_KEYS.length - 1 ? TERMINAL_KEY_HIT_SLOP.right : 0
              }}
              {...builtInPressProps(key)}
            >
              <Text style={styles.keyText}>{key.label}</Text>
            </Pressable>
          ))}
        </View>
        {builtInKey(BACKSPACE_KEY)}
        {/* In the sheet, Paste and the user's own keys are its rows, which close it first. */}
        {variant === 'row' && canPaste && (
          <Pressable
            style={keyStyle}
            disabled={!canSend}
            hitSlop={TERMINAL_KEY_HIT_SLOP}
            onPressIn={() => touch.arm('paste')}
            onPress={(event) => touch.fire('paste', event, () => void handlePaste())}
            accessibilityRole="button"
            accessibilityLabel={t(
              'session.accessoryKeys.pasteFromClipboard',
              'Paste from clipboard'
            )}
          >
            <ClipboardPaste size={15} color={colors.textPrimary} strokeWidth={2} />
          </Pressable>
        )}
        {variant === 'row' ? (
          <MobileSessionRowCustomKeys controller={controller} touch={touch} keyStyle={keyStyle} />
        ) : null}
      </ScrollView>
      {isWebRowOverflow ? (
        <Pressable
          style={({ pressed }) => [
            {
              width: 24,
              height: 30,
              borderRadius: 6,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: canScrollRowRight ? (pressed ? 0.6 : 1) : 0.3
            }
          ]}
          disabled={!canScrollRowRight}
          ref={
            Platform.OS === 'web'
              ? (node) => {
                  rightNudgeDomRef.current = node as unknown as HTMLElement | null
                }
              : undefined
          }
          onPress={() => nudgeRowScroll(Math.max(120, Math.round(rowViewportWidth * 0.7)))}
          accessibilityRole="button"
          accessibilityLabel={t('session.terminalToolbar.scrollKeysRight', 'Scroll keys right')}
        >
          <ChevronRight size={16} color={colors.textPrimary} strokeWidth={2.2} />
        </Pressable>
      ) : null}
      {/* Pinned outside the scroll, so the rest of the keys are always one tap away. */}
      {variant === 'row' ? (
        <Pressable
          style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}
          hitSlop={TERMINAL_KEY_HIT_SLOP}
          onPress={onMoreKeys}
          accessibilityRole="button"
          accessibilityLabel={t('session.accessoryKeys.moreKeys', 'More keys and actions')}
        >
          <Ellipsis size={16} color={colors.textPrimary} strokeWidth={2.2} />
        </Pressable>
      ) : null}
    </View>
  )
}
