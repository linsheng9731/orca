import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  type ComponentType,
  type Ref
} from 'react'
import {
  Platform,
  Pressable,
  Text,
  View,
  type HostInstance,
  type StyleProp,
  type ViewStyle
} from 'react-native'
import { feedback, radii, spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'

export const NAV_BAR_BUTTON_SIZE = 36
/** The pad around the circle that makes a 44 pt target; pages ignore hitSlop. Negative margins keep the 36 pt layout. */
const TARGET_PAD = spacing.xs

/** Set by a bar on light grey (a sheet's header, a grouped page): bgRaised is that grey, so its buttons take a fill that reads on it. */
export const NavBarButtonOnSheetContext = createContext(false)

type IconProps = { size?: number; color?: string; strokeWidth?: number }

type NavBarButtonProps = {
  ref?: Ref<HostInstance>
  icon: ComponentType<IconProps>
  accessibilityLabel: string
  onPress: () => void
  size?: number
  /** The screen or panel this button opens is showing. */
  active?: boolean
  disabled?: boolean
  /** Work it started is still running, e.g. a refresh; screen readers say so. */
  busy?: boolean
  /** The icon's colour while not active, e.g. a PR state's. */
  iconColor?: string
  /** A count on the button's corner, e.g. items that need you; nothing at 0. */
  badge?: { count: number; color: string }
  testID?: string
  /** Web ARIA disclosure state when this button toggles an expandable panel. */
  ariaExpanded?: boolean
  /** Web ARIA id of the panel this button controls when expanded. */
  ariaControls?: string
}

// A round top-bar button; the bar floats over content like the composer, so its buttons are round too.
// `ref` is the circle, so menus anchor to what the eye sees, not the larger target.
export function NavBarButton({
  ref,
  icon: Icon,
  accessibilityLabel,
  onPress,
  size = NAV_BAR_BUTTON_SIZE,
  active = false,
  disabled = false,
  busy = false,
  iconColor,
  badge,
  testID,
  ariaExpanded,
  ariaControls
}: NavBarButtonProps) {
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const onSheet = useContext(NavBarButtonOnSheetContext)
  const targetDomRef = useRef<HTMLElement | null>(null)
  const hadFocusBeforeDisableRef = useRef(false)
  const prevDisabledRef = useRef(disabled)
  const visuallyDisabled = disabled || busy
  const useIsomorphicLayoutEffect = Platform.OS === 'web' ? useLayoutEffect : useEffect
  const syncWebAria = useCallback(
    (el: HTMLElement | null) => {
      if (!el || typeof el.setAttribute !== 'function') {
        return
      }
      el.setAttribute('title', accessibilityLabel)
      if (ariaExpanded !== undefined) {
        el.setAttribute('aria-expanded', ariaExpanded ? 'true' : 'false')
      } else {
        el.removeAttribute('aria-expanded')
      }
      if (ariaControls) {
        el.setAttribute('aria-controls', ariaControls)
      } else {
        el.removeAttribute('aria-controls')
      }
    },
    [accessibilityLabel, ariaControls, ariaExpanded]
  )
  useEffect(() => {
    if (Platform.OS === 'web') {
      syncWebAria(targetDomRef.current)
    }
  }, [syncWebAria])
  // If a focused toolbar button is transiently disabled and then re-enabled while focus sits on BODY, restore it.
  useIsomorphicLayoutEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      return
    }
    const el = targetDomRef.current
    if (!prevDisabledRef.current && disabled) {
      hadFocusBeforeDisableRef.current = Boolean(el && document.activeElement === el)
    } else if (prevDisabledRef.current && !disabled && hadFocusBeforeDisableRef.current) {
      hadFocusBeforeDisableRef.current = false
      const active = document.activeElement
      if (
        el?.isConnected &&
        (!active || active === document.body || active === document.documentElement)
      ) {
        el.focus()
      }
    }
    prevDisabledRef.current = disabled
  }, [disabled])
  const setTargetRef = useCallback(
    (node: unknown) => {
      const el = node as HTMLElement | null
      targetDomRef.current = el
      if (Platform.OS === 'web') {
        syncWebAria(el)
      }
    },
    [syncWebAria]
  )
  return (
    <Pressable
      ref={Platform.OS === 'web' ? setTargetRef : undefined}
      testID={testID}
      style={styles.target}
      onPress={() => {
        if (visuallyDisabled) {
          return
        }
        onPress()
      }}
      // Keep busy toolbar buttons focusable on web (aria-disabled + aria-busy) so async refreshes never drop focus to BODY.
      disabled={Platform.OS === 'web' ? disabled : visuallyDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: visuallyDisabled, selected: active, busy }}
      {...(Platform.OS === 'web' ? ({ dataSet: { orcaHover: 'button' } } as object) : undefined)}
    >
      {(state) => {
        const hovered =
          Platform.OS === 'web' &&
          !visuallyDisabled &&
          (state as { pressed: boolean; hovered?: boolean }).hovered
        return (
          <View
            ref={ref}
            style={[
              styles.button,
              size !== NAV_BAR_BUTTON_SIZE && { width: size, height: size },
              onSheet && styles.onSheet,
              hovered && !active && styles.hovered,
              active && styles.active,
              state.pressed && !visuallyDisabled && styles.pressed,
              visuallyDisabled && styles.disabled
            ]}
          >
            <Icon
              size={18}
              color={active ? colors.bgBase : (iconColor ?? colors.textPrimary)}
              strokeWidth={2.1}
            />
            {badge ? <NavBarBadge count={badge.count} color={badge.color} /> : null}
          </View>
        )
      }}
    </Pressable>
  )
}

/** A count on a control's corner, ringed in the surface colour so it reads over the edge; nothing at 0. */
export function NavBarBadge({
  count,
  color,
  ringColor,
  style
}: {
  count: number
  color: string
  ringColor?: string
  style?: StyleProp<ViewStyle>
}) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  if (count <= 0) {
    return null
  }
  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: color, borderColor: ringColor ?? colors.bgBase },
        style
      ]}
    >
      <Text
        style={[
          styles.badgeText,
          { color: color === colors.agentQuestion ? colors.onAgentQuestion : colors.onAccent }
        ]}
      >
        {count > 99 ? '99+' : count}
      </Text>
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  target: { padding: TARGET_PAD, margin: -TARGET_PAD },
  button: {
    width: NAV_BAR_BUTTON_SIZE,
    height: NAV_BAR_BUTTON_SIZE,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgRaised
  },
  onSheet: { backgroundColor: colors.cardPillFill },
  hovered: { backgroundColor: colors.translucentFill },
  active: {
    backgroundColor: colors.surfaceBright
  },
  pressed: {
    opacity: feedback.pressedOpacity
  },
  disabled: {
    opacity: feedback.disabledOpacity
  },
  // 18 with its 2 pt ring leaves the 13 pt line of type.badge room.
  badge: {
    position: 'absolute',
    top: -spacing.xs,
    right: -spacing.xs,
    minWidth: 18,
    height: 18,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2
  },
  badgeText: type.badge
}))
