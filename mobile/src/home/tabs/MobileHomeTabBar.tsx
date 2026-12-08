import { Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Monitor, Settings } from 'lucide-react-native'
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming
} from 'react-native-reanimated'
import { pressFeedbackStyle } from '../../components/controls/press-feedback'
import { NavBarBadge } from '../../components/nav-bar/NavBarButton'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { useReduceMotion } from '../../platform/accessibility/use-reduced-motion'
import { radii, spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { HOME_TAB_ICONS, type HomeTabIconProps } from './home-tab-icons'
import { HOME_EASE_OUT, type HomeTabId } from './home-tabs'

export const HOME_TAB_BAR_HEIGHT = 52
export const HOME_DESKTOP_RAIL_WIDTH = 224

export function MobileHomeTabBar(props: {
  tabs: readonly HomeTabId[]
  active: HomeTabId
  bottomInset: number
  /** Agents that need you; shown on Agents. */
  agentsBadge: number
  /** Bots' Needs you items; shown on Bots. */
  botsBadge: number
  onSelect: (tab: HomeTabId) => void
  /** Vertical navigation rail for wide desktop browsers. */
  orientation?: 'horizontal' | 'vertical'
  onOpenSettings?: () => void
  onPairDesktop?: () => void
}) {
  const t = useMobileTranslation()
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const vertical = props.orientation === 'vertical'
  const tabRefs = useRef<Partial<Record<HomeTabId, HTMLElement | null>>>({})
  const labels: Record<HomeTabId, string> = {
    feed: t('home.tabs.feed', 'Feed'),
    bots: t('home.tabs.bots', 'Bots'),
    agents: t('home.tabs.agents', 'Agents'),
    usage: t('home.tabs.usage', 'Usage'),
    automations: t('home.tabs.automations', 'Automations')
  }
  const badges: Partial<Record<HomeTabId, number>> = {
    agents: props.agentsBadge,
    bots: props.botsBadge
  }

  const handleTabKeyDown = useCallback(
    (current: HomeTabId, key: string): boolean => {
      const idx = props.tabs.indexOf(current)
      if (idx === -1) return false
      const nextKey = vertical ? 'ArrowDown' : 'ArrowRight'
      const prevKey = vertical ? 'ArrowUp' : 'ArrowLeft'
      let targetIdx = -1
      if (key === nextKey) {
        targetIdx = (idx + 1) % props.tabs.length
      } else if (key === prevKey) {
        targetIdx = (idx - 1 + props.tabs.length) % props.tabs.length
      } else if (key === 'Home') {
        targetIdx = 0
      } else if (key === 'End') {
        targetIdx = props.tabs.length - 1
      }
      if (targetIdx === -1) return false
      const targetTab = props.tabs[targetIdx]
      if (!targetTab) return false
      props.onSelect(targetTab)
      tabRefs.current[targetTab]?.focus()
      return true
    },
    [props]
  )

  if (vertical) {
    return (
      <View style={styles.rail} accessibilityRole="navigation" accessibilityLabel="Orca">
        <View style={styles.railBrand}>
          <Text style={styles.railBrandTitle}>Orca</Text>
          <View style={styles.railBrandBadge}>
            <Text style={styles.railBrandBadgeText}>Web</Text>
          </View>
        </View>
        <View
          style={styles.railList}
          accessibilityRole="tablist"
          {...(Platform.OS === 'web' ? ({ 'aria-orientation': 'vertical' } as object) : undefined)}
        >
          {props.tabs.map((tab) => (
            <TabButton
              key={tab}
              tabId={tab}
              vertical
              icon={HOME_TAB_ICONS[tab]}
              label={labels[tab]}
              selected={tab === props.active}
              badge={badges[tab] ?? 0}
              onPress={() => props.onSelect(tab)}
              onRegisterNode={(node) => {
                tabRefs.current[tab] = node
              }}
              onKeyDown={(key) => handleTabKeyDown(tab, key)}
            />
          ))}
        </View>
        {props.onPairDesktop || props.onOpenSettings ? (
          <View style={styles.railFooter}>
            {props.onPairDesktop ? (
              <RailActionButton
                testID="home-pair-button"
                icon={<Monitor size={17} color={colors.textSecondary} strokeWidth={2} />}
                label={t('home.computers.pairComputer', 'Pair a computer')}
                onPress={props.onPairDesktop}
              />
            ) : null}
            {props.onOpenSettings ? (
              <RailActionButton
                testID="home-settings-button"
                icon={<Settings size={17} color={colors.textSecondary} strokeWidth={2} />}
                label={t('common.settings', 'Settings')}
                onPress={props.onOpenSettings}
              />
            ) : null}
          </View>
        ) : null}
      </View>
    )
  }

  return (
    <View
      // Why lg: some Android tablets report a gesture inset smaller than the visible pill (#41969).
      style={[styles.bar, { paddingBottom: Math.max(props.bottomInset, spacing.lg) }]}
      // Android has no 'tabbar' role and crashes on mount; iOS keeps its tab-bar trait.
      accessibilityRole={Platform.OS === 'ios' ? 'tabbar' : 'tablist'}
      {...(Platform.OS === 'web' ? ({ 'aria-orientation': 'horizontal' } as object) : undefined)}
    >
      {props.tabs.map((tab) => (
        <TabButton
          key={tab}
          tabId={tab}
          vertical={false}
          icon={HOME_TAB_ICONS[tab]}
          label={labels[tab]}
          selected={tab === props.active}
          badge={badges[tab] ?? 0}
          onPress={() => props.onSelect(tab)}
          onRegisterNode={(node) => {
            tabRefs.current[tab] = node
          }}
          onKeyDown={(key) => handleTabKeyDown(tab, key)}
        />
      ))}
    </View>
  )
}

function RailActionButton(props: {
  icon: React.JSX.Element
  label: string
  onPress: () => void
  testID?: string
}) {
  const styles = useThemedStyles(stylesSheet)
  return (
    <Pressable
      testID={props.testID}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      onPress={props.onPress}
      {...(Platform.OS === 'web' ? ({ dataSet: { orcaHover: 'row' } } as object) : undefined)}
      style={(state) => {
        const hovered =
          Platform.OS === 'web' && (state as { pressed: boolean; hovered?: boolean }).hovered
        return [styles.railAction, (state.pressed || hovered) && styles.railActionHover]
      }}
    >
      {props.icon}
      <Text style={styles.railActionLabel} numberOfLines={1}>
        {props.label}
      </Text>
    </Pressable>
  )
}

function TabButton(props: {
  tabId: HomeTabId
  vertical: boolean
  icon: (props: HomeTabIconProps) => React.JSX.Element
  label: string
  selected: boolean
  badge: number
  onPress: () => void
  onRegisterNode?: (node: HTMLElement | null) => void
  onKeyDown?: (key: string) => boolean
}) {
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const Icon = props.icon
  const tint = props.selected ? colors.textPrimary : colors.textMuted
  const webNodeRef = useRef<HTMLElement | null>(null)
  const syncWebTabAttrs = useCallback(
    (el: HTMLElement | null) => {
      if (!el || typeof el.setAttribute !== 'function') {
        return
      }
      el.setAttribute('id', `orca-home-tab-${props.tabId}`)
      el.setAttribute('aria-selected', props.selected ? 'true' : 'false')
      el.setAttribute('aria-controls', `orca-home-tabpanel-${props.tabId}`)
      el.setAttribute('tabindex', props.selected ? '0' : '-1')
    },
    [props.selected, props.tabId]
  )

  const handleNode = useCallback(
    (node: unknown) => {
      const el = Platform.OS === 'web' ? (node as HTMLElement | null) : null
      webNodeRef.current = el
      props.onRegisterNode?.(el)
      syncWebTabAttrs(el)
    },
    [props, syncWebTabAttrs]
  )

  useEffect(() => {
    if (Platform.OS !== 'web') {
      return
    }
    syncWebTabAttrs(webNodeRef.current)
  }, [syncWebTabAttrs])

  useEffect(() => {
    const el = webNodeRef.current
    if (Platform.OS !== 'web' || !el || !props.onKeyDown) return
    const listener = (event: KeyboardEvent) => {
      if (props.onKeyDown?.(event.key)) {
        event.preventDefault()
      }
    }
    el.addEventListener('keydown', listener)
    return () => el.removeEventListener('keydown', listener)
  }, [props.onKeyDown])

  if (props.vertical) {
    return (
      <Pressable
        ref={Platform.OS === 'web' ? handleNode : undefined}
        {...(Platform.OS === 'web' ? ({ tabIndex: props.selected ? 0 : -1 } as object) : undefined)}
        accessibilityRole="tab"
        accessibilityLabel={props.badge > 0 ? `${props.label}, ${props.badge}` : props.label}
        accessibilityState={{ selected: props.selected }}
        onPress={props.onPress}
        style={(state) => {
          const hovered =
            Platform.OS === 'web' && (state as { pressed: boolean; hovered?: boolean }).hovered
          return [
            styles.railTab,
            props.selected && styles.railTabActive,
            (state.pressed || (hovered && !props.selected)) && styles.railTabHover
          ]
        }}
      >
        <View style={styles.railIcon}>
          <Icon size={18} color={tint} active={props.selected} />
        </View>
        <Text
          style={[styles.railLabel, { color: tint }, props.selected && styles.railLabelActive]}
          numberOfLines={1}
        >
          {props.label}
        </Text>
        {props.badge > 0 ? (
          <View style={[styles.railBadge, { backgroundColor: colors.agentQuestion }]}>
            <Text style={[styles.railBadgeText, { color: colors.onAgentQuestion }]}>
              {props.badge > 99 ? '99+' : props.badge}
            </Text>
          </View>
        ) : null}
      </Pressable>
    )
  }

  return (
    <Pressable
      ref={Platform.OS === 'web' ? handleNode : undefined}
      {...(Platform.OS === 'web' ? ({ tabIndex: props.selected ? 0 : -1 } as object) : undefined)}
      accessibilityRole="tab"
      accessibilityLabel={props.badge > 0 ? `${props.label}, ${props.badge}` : props.label}
      accessibilityState={{ selected: props.selected }}
      onPress={props.onPress}
      // A tab is a button, so it dims while held; it never scales.
      style={(state) => {
        const hovered =
          Platform.OS === 'web' && (state as { pressed: boolean; hovered?: boolean }).hovered
        return [
          styles.tab,
          hovered && !props.selected && styles.tabHover,
          pressFeedbackStyle('button', state.pressed, {
            fill: colors.translucentFill,
            reduceMotion: false
          })
        ]
      }}
    >
      <View style={styles.icon}>
        <Icon size={24} color={tint} active={props.selected} />
        <TabBadge count={props.badge} />
      </View>
      <Text style={[styles.label, { color: tint }]} numberOfLines={1}>
        {props.label}
      </Text>
    </Pressable>
  )
}

const BADGE_IN_MS = 150
const BADGE_OUT_MS = 120
const BADGE_FROM_SCALE = 0.9

/**
 * Needs-you count on a tab: it fades in growing from 0.9, fades out when the count reaches 0, and
 * stays still while the count changes. Shared values, not layout animations: the tab bar hides with
 * display none under the keyboard, which a layout animation would read as an unmount and a remount.
 */
function TabBadge({ count }: { count: number }) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  // Reduce Motion keeps the fade and drops the growth.
  const reduceMotion = useReduceMotion()
  const shown = count > 0
  // The count it fades out with once it reaches 0.
  const [lastCount, setLastCount] = useState(count)
  if (shown && count !== lastCount) {
    setLastCount(count)
  }
  const progress = useSharedValue(0)
  useEffect(() => {
    progress.set(
      withTiming(shown ? 1 : 0, {
        duration: shown ? BADGE_IN_MS : BADGE_OUT_MS,
        easing: HOME_EASE_OUT,
        reduceMotion: ReduceMotion.Never
      })
    )
  }, [progress, shown])
  const style = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [
      { scale: reduceMotion ? 1 : BADGE_FROM_SCALE + (1 - BADGE_FROM_SCALE) * progress.get() }
    ]
  }))
  return (
    <Animated.View style={[styles.badgeAnchor, style]} pointerEvents="none">
      <NavBarBadge
        count={shown ? count : lastCount}
        color={colors.agentQuestion}
        ringColor={colors.bgBase}
        style={styles.badge}
      />
    </Animated.View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  bar: {
    flexDirection: 'row',
    paddingTop: 6,
    paddingHorizontal: spacing.xs,
    backgroundColor: colors.bgBase,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle
  },
  tab: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    gap: 3,
    paddingTop: 2,
    borderRadius: radii.control
  },
  tabHover: {
    backgroundColor: colors.translucentFill
  },
  icon: { width: 30, height: 26, alignItems: 'center', justifyContent: 'center' },
  label: type.tabLabel,
  // Over the glyph's top-right shoulder, where the old badge sat.
  badgeAnchor: { position: 'absolute', top: -spacing.xs, left: 20 },
  badge: { position: 'relative', top: 0, right: 0 },
  // Desktop left navigation rail
  rail: {
    width: HOME_DESKTOP_RAIL_WIDTH,
    flexShrink: 0,
    backgroundColor: colors.bgBase,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: colors.borderSubtle,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
    paddingHorizontal: spacing.sm,
    justifyContent: 'space-between'
  },
  railBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md
  },
  railBrandTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
    color: colors.textPrimary
  },
  railBrandBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radii.pill,
    backgroundColor: colors.bgRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle
  },
  railBrandBadgeText: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4
  },
  railList: {
    flex: 1,
    gap: 2
  },
  railTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 38,
    paddingHorizontal: spacing.md,
    borderRadius: radii.control
  },
  railTabActive: {
    backgroundColor: colors.bgRaised
  },
  railTabHover: {
    backgroundColor: colors.translucentFill
  },
  railIcon: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center'
  },
  railLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500'
  },
  railLabelActive: {
    fontWeight: '600'
  },
  railBadge: {
    minWidth: 20,
    height: 18,
    paddingHorizontal: 6,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center'
  },
  railBadgeText: {
    fontSize: 11,
    fontWeight: '600'
  },
  railFooter: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
    paddingTop: spacing.sm,
    gap: 2
  },
  railAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radii.control
  },
  railActionHover: {
    backgroundColor: colors.translucentFill
  },
  railActionLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    color: colors.textSecondary
  }
}))
