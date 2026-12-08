import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react'
import { Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import { X } from 'lucide-react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { useKeyboardOcclusion } from '../../platform/keyboard/keyboard-occlusion'
import { useReducedMotionEnabled } from '../../platform/accessibility/use-reduced-motion'
import { feedback, radii, spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { BOTTOM_DRAWER_EASING } from '../bottom-drawer/bottom-drawer-constants'
import { MobileSearchField } from '../controls/MobileSearchField'
import { useMobileDictationClearance } from '../../dictation/mobile-dictation-host-context'

const FADE_ID = 'bottom-search-bar-fade'
const BUTTON_SIZE = 44
const LEADING_SLIDE_MS = 220

type IconProps = { size?: number; color?: string; strokeWidth?: number }

type BarButton = {
  icon: ComponentType<IconProps>
  accessibilityLabel: string
  onPress: () => void
  disabled?: boolean
  /** A filter is applied: the button lights up and shows the count. */
  badge?: number
  /** A primary drawn like the filter button instead of filled, e.g. Tasks' New issue. */
  plain?: boolean
  testID?: string
}

type BottomSearchBarProps = {
  value: string
  onChangeText: (text: string) => void
  placeholder: string
  /** Bottom safe-area inset of the screen. */
  bottomInset: number
  /** Usually filters or view options. Hidden while searching. */
  leading?: BarButton
  /** Filters that narrow a search, e.g. Tasks': the leading button returns once the keyboard is down. */
  leadingWithSearch?: boolean
  /** The screen's primary action, e.g. New workspace. Gives way to Close while searching. */
  primary?: BarButton
  /** How much of the screen's bottom the bar and keyboard cover; lists and empty states pad by it. */
  onCoveredHeightChange?: (height: number) => void
  /** For screens that search on Return rather than as you type. */
  onSubmitEditing?: () => void
  onBlur?: () => void
  /** Close's way out of search, e.g. back to a preset query; defaults to emptying the field. */
  onClear?: () => void
  /** Whether the field holds a search; defaults to non-empty text. False for a seeded default query. */
  hasSearch?: boolean
  editable?: boolean
  accessibilityLabel?: string
  /** Pinned under a sheet's page: the sheet insets its sides and rides the keyboard, and the fade is the sheet's colour. */
  inSheet?: boolean
  /** Over a grouped page (grey under white groups): the fade is the page's grey. */
  grouped?: boolean
  /** Desktop toolbar placement: inline in flow (at top of list/sidebar) instead of fixed bottom thumb bar. */
  inline?: boolean
  /** Optional centered maxWidth for inline desktop toolbars. */
  maxWidth?: number
}

// Search lives under the thumb on mobile, and inline at the top of lists/sidebars on desktop web.
export function BottomSearchBar({
  value,
  onChangeText,
  placeholder,
  bottomInset,
  leading,
  leadingWithSearch = false,
  primary,
  onCoveredHeightChange,
  onSubmitEditing,
  onBlur,
  onClear,
  hasSearch,
  editable,
  accessibilityLabel,
  inSheet = false,
  grouped = false,
  inline = false,
  maxWidth
}: BottomSearchBarProps) {
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  const keyboardHeight = useKeyboardOcclusion()
  const keyboardUp = keyboardHeight > 0
  const fadeId = inSheet ? `${FADE_ID}-sheet` : grouped ? `${FADE_ID}-grouped` : FADE_ID
  const fadeColor = inSheet ? colors.sheetSurface : grouped ? colors.groupedPage : colors.bgBase
  const [focused, setFocused] = useState(false)
  const [barHeight, setBarHeight] = useState(0)
  const barDomRef = useRef<HTMLElement | null>(null)
  const coveredHeight = inline ? 0 : barHeight + (inSheet ? 0 : keyboardHeight)
  useEffect(() => {
    onCoveredHeightChange?.(coveredHeight)
  }, [coveredHeight, onCoveredHeightChange])
  useMobileDictationClearance(coveredHeight)
  // Close stays until the keyboard is down on native; on desktop web tie Close strictly to active query so refocusing the field does not reopen Close.
  const searching =
    inline || Platform.OS === 'web'
      ? (hasSearch ?? value.trim() !== '')
      : focused || keyboardUp || (hasSearch ?? value.trim() !== '')

  const closeSearch = () => {
    if (onClear) {
      onClear()
    } else {
      onChangeText('')
    }
    if (Platform.OS === 'web') {
      // Return focus to the search input instead of morphing into the primary action or dropping to BODY.
      const input = barDomRef.current?.querySelector<HTMLInputElement>('input')
      if (input && !input.disabled) {
        input.focus()
        return
      }
    }
    setFocused(false)
    Keyboard.dismiss()
  }

  return (
    <View
      ref={
        Platform.OS === 'web'
          ? (node) => {
              barDomRef.current = node as unknown as HTMLElement | null
            }
          : undefined
      }
      style={[
        inline ? styles.barInline : styles.bar,
        !inline &&
          (inSheet
            ? styles.barInSheet
            : keyboardUp
              ? { bottom: keyboardHeight, paddingBottom: spacing.sm }
              : { paddingBottom: Math.max(bottomInset, spacing.lg) }),
        inline && maxWidth !== undefined
          ? { maxWidth, width: '100%' as const, alignSelf: 'center' as const }
          : null
      ]}
      onLayout={(event) => {
        if (!inline) {
          setBarHeight(event.nativeEvent.layout.height)
        }
      }}
    >
      {inline ? null : (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id={fadeId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={fadeColor} stopOpacity={0} />
                <Stop offset="0.45" stopColor={fadeColor} stopOpacity={1} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill={`url(#${fadeId})`} />
          </Svg>
        </View>
      )}
      <View style={styles.row}>
        {leading ? (
          <LeadingSlot
            button={leading}
            hidden={inline ? false : leadingWithSearch ? focused || keyboardUp : searching}
            compact={inline}
          />
        ) : null}
        <View style={styles.search}>
          <MobileSearchField
            value={value}
            onChangeText={onChangeText}
            placeholder={placeholder}
            onClear={Platform.OS === 'web' ? closeSearch : undefined}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              setFocused(false)
              onBlur?.()
            }}
            onSubmitEditing={onSubmitEditing}
            // On native, Close beside the field is the one way out; on desktop web show the standard Clear search button inside the field.
            showClear={Platform.OS === 'web' ? value.length > 0 : false}
            editable={editable}
            accessibilityLabel={accessibilityLabel}
            style={[styles.field, inline && styles.fieldInline]}
          />
        </View>
        {searching && Platform.OS !== 'web' ? (
          <RoundButton
            key="close-search"
            compact={inline}
            button={{
              icon: X,
              accessibilityLabel: t('components.bottomSearchBar.closeSearch', 'Close search'),
              onPress: closeSearch
            }}
          />
        ) : primary ? (
          <RoundButton
            key="primary-action"
            compact={inline}
            button={primary}
            emphasis={!primary.plain}
          />
        ) : null}
      </View>
    </View>
  )
}

// Folds the leading button's slot away while searching, so the field grows instead of jumping.
function LeadingSlot({
  button,
  hidden,
  compact = false
}: {
  button: BarButton
  hidden: boolean
  compact?: boolean
}) {
  const styles = useThemedStyles(stylesSheet)
  const reducedMotion = useReducedMotionEnabled()
  const slotDomRef = useRef<HTMLElement | null>(null)
  const shown = useSharedValue(hidden ? 0 : 1)
  const size = compact ? 36 : BUTTON_SIZE
  useEffect(() => {
    shown.value = withTiming(hidden ? 0 : 1, {
      duration: reducedMotion === true ? 0 : LEADING_SLIDE_MS,
      easing: BOTTOM_DRAWER_EASING
    })
  }, [hidden, reducedMotion, shown])
  useEffect(() => {
    if (Platform.OS !== 'web' || !slotDomRef.current) {
      return
    }
    ;(slotDomRef.current as HTMLElement & { inert?: boolean }).inert = hidden
  }, [hidden])
  // The page bundle has no worklet plugin, so web mappers read only the dependency list.
  const slotStyle = useAnimatedStyle(
    () => ({ width: shown.value * (size + spacing.sm), opacity: shown.value }),
    [shown, size]
  )
  return (
    <Animated.View
      ref={
        Platform.OS === 'web'
          ? (node: unknown) => {
              const el = node as HTMLElement | null
              slotDomRef.current = el
              if (el) {
                ;(el as HTMLElement & { inert?: boolean }).inert = hidden
              }
            }
          : undefined
      }
      style={[styles.leadingSlot, slotStyle]}
      pointerEvents={hidden ? 'none' : 'auto'}
      aria-hidden={hidden}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
    >
      <RoundButton button={hidden ? { ...button, disabled: true } : button} compact={compact} />
    </Animated.View>
  )
}

function RoundButton({
  button,
  emphasis = false,
  compact = false
}: {
  button: BarButton
  emphasis?: boolean
  compact?: boolean
}) {
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const { icon: Icon, badge = 0 } = button
  const lit = badge > 0
  const setButtonRef = useCallback(
    (node: unknown) => {
      if (
        Platform.OS === 'web' &&
        node &&
        typeof (node as HTMLElement).setAttribute === 'function'
      ) {
        ;(node as HTMLElement).setAttribute('title', button.accessibilityLabel)
      }
    },
    [button.accessibilityLabel]
  )
  return (
    <Pressable
      ref={Platform.OS === 'web' ? setButtonRef : undefined}
      testID={button.testID}
      onPress={button.onPress}
      disabled={button.disabled}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={button.accessibilityLabel}
      accessibilityState={{ disabled: button.disabled === true, selected: lit }}
      {...(Platform.OS === 'web' ? ({ dataSet: { orcaHover: 'button' } } as object) : undefined)}
      style={(state) => {
        const hovered =
          Platform.OS === 'web' &&
          !button.disabled &&
          (state as { pressed: boolean; hovered?: boolean }).hovered
        return [
          styles.button,
          compact && styles.buttonCompact,
          emphasis && styles.buttonEmphasis,
          hovered && !emphasis && styles.buttonHover,
          lit && styles.buttonLit,
          state.pressed && styles.pressed,
          button.disabled && styles.disabled
        ]
      }}
    >
      <Icon
        size={compact ? 17 : 20}
        color={emphasis ? colors.onCreateActionFill : colors.textPrimary}
        strokeWidth={2.2}
      />
      {lit ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      ) : null}
    </Pressable>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 36,
    paddingHorizontal: spacing.md
  },
  barInline: {
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
    paddingHorizontal: spacing.md
  },
  barInSheet: { paddingHorizontal: 0, paddingBottom: 0 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  // The slot carries its own gap, so the row's gap is cancelled once it folds to zero.
  leadingSlot: {
    marginRight: -spacing.sm
  },
  search: {
    flex: 1,
    minWidth: 0
  },
  // The pill wears the round buttons' fill and hairline, so the bar reads as one set.
  field: {
    minHeight: BUTTON_SIZE,
    borderRadius: radii.pill,
    backgroundColor: colors.bgRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.composerBorder
  },
  fieldInline: {
    minHeight: 36,
    borderRadius: radii.control
  },
  button: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.composerBorder
  },
  buttonCompact: {
    width: 36,
    height: 36,
    borderRadius: radii.control
  },
  buttonHover: {
    backgroundColor: colors.translucentFill
  },
  buttonEmphasis: {
    backgroundColor: colors.createActionFill,
    borderColor: 'transparent'
  },
  buttonLit: {
    borderColor: colors.textSecondary
  },
  pressed: {
    opacity: feedback.pressedOpacity
  },
  disabled: {
    opacity: feedback.disabledOpacity
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentBlue
  },
  badgeText: {
    ...type.badge,
    color: colors.onAccent
  }
}))
