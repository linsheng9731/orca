import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject
} from 'react'
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type HostInstance
} from 'react-native'
import { Check } from 'lucide-react-native'
import { useReduceMotion } from '../../platform/accessibility/use-reduced-motion'
import { useBackClaim } from '../../navigation/use-back-claim'
import { radii, spacing, type, typography } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import type { ActionSheetAction } from '../sheets/ActionSheetModal'
import { useWindowSafeAreaInsets } from '../../layout/side-safe-area'
import { placePullDownMenu, type PullDownMenuPlacement } from './pull-down-menu-placement'
import { useMotionState } from '../motion/page-motion'
import { MotionView } from '../motion/css-transition'
import { EASE_OUT } from '../motion/sheet-motion-values'
import { MOTION_ROLES } from '../motion/motion-roles'
import { pressFeedbackStyle } from '../controls/press-feedback'

const { menuOpen, menuClose } = MOTION_ROLES

type PullDownMenuGroups = readonly (readonly ActionSheetAction[])[]

type ClosedPullDownMenuItem = Omit<ActionSheetAction, 'onPress' | 'renderIcon'> & {
  renderedIcon?: ReactNode
}

type ClosedPullDownMenuSnapshot = {
  footer: string | null
  groups: readonly (readonly ClosedPullDownMenuItem[])[]
}

function freezeMenuGroups(
  groups: PullDownMenuGroups
): readonly (readonly ClosedPullDownMenuItem[])[] {
  return groups.map((group) =>
    group.map(({ onPress: _onPress, renderIcon, ...display }) =>
      renderIcon ? { ...display, renderedIcon: renderIcon() } : display
    )
  )
}

type PullDownMenuProps = {
  visible: boolean
  /** The button the menu drops from. */
  anchorRef: RefObject<HostInstance | null>
  /** Groups are separated by a thicker divider, like an iOS menu's sections; a builder runs only while placed. */
  groups: PullDownMenuGroups | (() => PullDownMenuGroups)
  /** Optional read-only caption below the last group; on a top-anchored menu, late updates never shift rows. */
  footer?: string | null
  align?: 'end' | 'center'
  accessibilityLabel?: string
  onClose: () => void
}

// The iOS pull-down: a small menu dropping from the button that opened it, instead of a sheet from the bottom.
export function PullDownMenu({
  visible,
  anchorRef,
  groups,
  footer,
  align,
  accessibilityLabel,
  onClose
}: PullDownMenuProps) {
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  const window = useWindowDimensions()
  const insets = useWindowSafeAreaInsets()
  const reduceMotion = useReduceMotion()
  const [placement, setPlacement] = useState<PullDownMenuPlacement | null>(null)
  const [inferredLabel, setInferredLabel] = useState<string | null>(null)
  // The Modal outlives `visible` by the exit fade, so the menu fades out instead of vanishing.
  const [presented, setPresented] = useState(visible)
  if (visible && !presented) {
    setPresented(true)
  }
  const pendingRef = useRef<(() => void) | null>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const pendingRestoreFocusRef = useRef<HTMLElement | null>(null)
  const pendingTabMoveRef = useRef<{
    trigger: HTMLElement
    direction: 'forward' | 'backward'
  } | null>(null)
  const menuContainerRef = useRef<HTMLElement | null>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const didAutoFocusRef = useRef(false)
  // The rows the user pressed fade out as they were, without retaining action closures.
  const [closedOn, setClosedOn] = useState<ClosedPullDownMenuSnapshot | null>(null)
  if (visible && closedOn) {
    setClosedOn(null)
  }
  const frozen = visible ? null : closedOn

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      return
    }
    const anchor = anchorRef.current as unknown as HTMLElement | null
    const trigger =
      anchor?.closest<HTMLElement>('[role="button"], button') ??
      anchor?.querySelector<HTMLElement>('[role="button"], button') ??
      anchor
    if (trigger && typeof trigger.setAttribute === 'function') {
      trigger.setAttribute('aria-haspopup', 'menu')
      trigger.setAttribute('aria-expanded', visible ? 'true' : 'false')
    }
    if (visible) {
      pendingTabMoveRef.current = null
      pendingRestoreFocusRef.current = null
      const triggerLabel =
        trigger?.getAttribute?.('aria-label')?.trim() || trigger?.textContent?.trim() || null
      setInferredLabel(triggerLabel)
      const active = document.activeElement
      // Prefer the menu button trigger so Escape from a pull-down menu opened via pointer while a terminal/hidden input was focused returns focus to the visible trigger.
      const visibleTrigger =
        trigger instanceof HTMLElement &&
        trigger.isConnected &&
        trigger.getClientRects().length > 0
          ? trigger
          : null
      previousFocusRef.current =
        visibleTrigger ??
        (active instanceof HTMLElement &&
        active !== document.body &&
        active !== document.documentElement
          ? active
          : trigger)
      return
    }
    didAutoFocusRef.current = false
    // Queue focus restoration to run once the closing <Modal> unmounts so Modal unmount never drops focus to BODY.
    if (!pendingRef.current && !pendingTabMoveRef.current) {
      const toRestore = previousFocusRef.current ?? trigger
      previousFocusRef.current = null
      if (toRestore?.isConnected) {
        pendingRestoreFocusRef.current = toRestore
        requestAnimationFrame(() => {
          if (toRestore.isConnected) {
            toRestore.focus()
          }
        })
      }
    }
  }, [anchorRef, visible])

  // Re-assert trigger focus right after RNW <Modal> unmounts (after exit fade) so focus never lands on BODY.
  useEffect(() => {
    if (Platform.OS !== 'web' || presented || !pendingRestoreFocusRef.current) {
      return
    }
    if (pendingRef.current || pendingTabMoveRef.current) {
      pendingRestoreFocusRef.current = null
      return
    }
    const target = pendingRestoreFocusRef.current
    pendingRestoreFocusRef.current = null
    const restore = () => {
      if (
        !target.isConnected ||
        document.querySelector('[role="dialog"][aria-modal="true"], [role="menu"]')
      ) {
        return
      }
      const active = document.activeElement
      if (active === target) {
        return
      }
      if (
        !active ||
        active === document.body ||
        active === document.documentElement ||
        !active.isConnected ||
        active.getClientRects().length === 0
      ) {
        target.focus()
      }
    }
    restore()
    const f1 = requestAnimationFrame(() => {
      restore()
    })
    const t1 = setTimeout(restore, 60)
    return () => {
      cancelAnimationFrame(f1)
      clearTimeout(t1)
    }
  }, [presented])

  // Move focus past the trigger after RNW <Modal> unmounts so ModalFocusTrap cleanup cannot snap focus back.
  useEffect(() => {
    if (Platform.OS !== 'web' || presented || !pendingTabMoveRef.current) {
      return
    }
    const move = pendingTabMoveRef.current
    pendingTabMoveRef.current = null
    const focusNeighbor = () => {
      if (!move.trigger.isConnected) {
        return
      }
      const selector =
        'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
      const tabbables = Array.from(document.querySelectorAll<HTMLElement>(selector)).filter(
        (el) =>
          el.getClientRects().length > 0 &&
          el.getAttribute('aria-hidden') !== 'true' &&
          el.getAttribute('aria-disabled') !== 'true' &&
          !el.closest('[aria-hidden="true"], [inert]')
      )
      const idx = tabbables.indexOf(move.trigger)
      if (idx !== -1 && tabbables.length > 1) {
        const delta = move.direction === 'forward' ? 1 : -1
        tabbables[(idx + delta + tabbables.length) % tabbables.length]?.focus()
      }
    }
    const frame = requestAnimationFrame(() => {
      requestAnimationFrame(focusNeighbor)
    })
    return () => cancelAnimationFrame(frame)
  }, [presented])

  // Neutralize RNW <Modal>'s unnamed outer [role="dialog"] wrapper so PullDownMenu exposes only its menu role.
  useEffect(() => {
    if (Platform.OS !== 'web' || !presented || !placement) {
      return
    }
    const observers: MutationObserver[] = []
    const frame = requestAnimationFrame(() => {
      const container = menuContainerRef.current
      if (!container) {
        return
      }
      const neutralize = (el: HTMLElement) => {
        if (el.getAttribute('role') === 'dialog') {
          el.setAttribute('role', 'presentation')
        }
        if (el.hasAttribute('aria-modal')) {
          el.removeAttribute('aria-modal')
        }
      }
      let parent = container.parentElement
      while (parent) {
        if (parent.getAttribute('role') === 'dialog' || parent.hasAttribute('aria-modal')) {
          const target = parent
          neutralize(target)
          if (typeof MutationObserver !== 'undefined') {
            const observer = new MutationObserver(() => neutralize(target))
            observer.observe(target, { attributes: true, attributeFilter: ['role', 'aria-modal'] })
            observers.push(observer)
          }
        }
        parent = parent.parentElement
      }
    })
    return () => {
      cancelAnimationFrame(frame)
      for (const observer of observers) {
        observer.disconnect()
      }
    }
  }, [placement, presented])

  const hasPlacement = placement !== null
  useEffect(() => {
    if (Platform.OS !== 'web' || !visible || !hasPlacement || globalThis.window === undefined) {
      return
    }
    const getItems = (): HTMLElement[] => {
      const root = menuContainerRef.current
      if (!root) {
        return []
      }
      return Array.from(
        root.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')
      )
    }
    let frame: number | null = null
    if (!didAutoFocusRef.current) {
      didAutoFocusRef.current = true
      frame = requestAnimationFrame(() => {
        const items = getItems()
        if (items.length > 0 && !items.includes(document.activeElement as HTMLElement)) {
          items[0]?.focus()
        } else if (items.length === 0) {
          menuContainerRef.current?.focus()
        }
      })
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Tab') {
        event.preventDefault()
        const anchor = anchorRef.current as unknown as HTMLElement | null
        const fallbackTrigger =
          anchor?.closest<HTMLElement>('[role="button"], button') ??
          anchor?.querySelector<HTMLElement>('[role="button"], button') ??
          anchor
        const trigger = previousFocusRef.current ?? fallbackTrigger
        previousFocusRef.current = null
        if (trigger) {
          pendingTabMoveRef.current = {
            trigger,
            direction: event.shiftKey ? 'backward' : 'forward'
          }
        }
        setPresented(false)
        setPlacement(null)
        setClosedOn(null)
        onCloseRef.current()
        return
      }
      const items = getItems()
      if (items.length === 0) {
        return
      }
      const currentIndex = items.indexOf(document.activeElement as HTMLElement)
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        items[(currentIndex + 1 + items.length) % items.length]?.focus()
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        items[(currentIndex - 1 + items.length) % items.length]?.focus()
      } else if (event.key === 'Home') {
        event.preventDefault()
        items[0]?.focus()
      } else if (event.key === 'End') {
        event.preventDefault()
        items[items.length - 1]?.focus()
      }
    }
    globalThis.addEventListener('keydown', onKeyDown)
    return () => {
      if (frame !== null) {
        cancelAnimationFrame(frame)
      }
      globalThis.removeEventListener('keydown', onKeyDown)
    }
  }, [anchorRef, hasPlacement, visible])

  useLayoutEffect(() => {
    if (!visible) {
      return
    }
    anchorRef.current?.measureInWindow((x, y, width, height) => {
      setPlacement(placePullDownMenu({ anchor: { x, y, width, height }, window, insets, align }))
    })
  }, [anchorRef, visible, window.width, window.height, insets, align])

  // The modal goes once the close has played; reopening mid-close keeps it and grows back from there.
  useEffect(() => {
    if (visible || !presented) {
      return
    }
    const timer = setTimeout(() => {
      setPresented(false)
      setPlacement(null)
      setClosedOn(null)
    }, menuClose.opacityMs)
    return () => clearTimeout(timer)
  }, [presented, visible])

  // An action that opens its own sheet runs once the menu's modal is gone; iOS can't present over it.
  useEffect(() => {
    if (presented || !pendingRef.current) {
      return
    }
    const run = pendingRef.current
    pendingRef.current = null
    const triggerToFocus = previousFocusRef.current
    previousFocusRef.current = null
    const frame = requestAnimationFrame(() => {
      // Restore trigger focus right before running so dialogs opened from the menu capture the trigger as their opener.
      if (Platform.OS === 'web' && triggerToFocus?.isConnected) {
        triggerToFocus.focus()
      }
      run()
    })
    return () => cancelAnimationFrame(frame)
  }, [presented])

  const shownFooter = frozen ? frozen.footer : placement ? (footer ?? null) : null
  const liveGroups =
    frozen || !placement
      ? []
      : (typeof groups === 'function' ? groups() : groups)
          .map((group) => group.filter(Boolean))
          .filter((group) => group.length > 0)
  const shown: readonly (readonly (ActionSheetAction | ClosedPullDownMenuItem)[])[] =
    frozen?.groups ?? liveGroups

  const press = (action: ActionSheetAction) => {
    if (action.closeBeforePress) {
      pendingRef.current = action.onPress
      onClose()
      return
    }
    action.onPress()
    if (!action.skipAutoClose) {
      setClosedOn({ groups: freezeMenuGroups(liveGroups), footer: shownFooter })
      onClose()
    }
  }

  // The page's Back (Android, the iOS edge swipe) closes the menu before the screen under it.
  useBackClaim(
    visible
      ? () => {
          onClose()
          return true
        }
      : null
  )
  return (
    <Modal visible={presented} transparent animationType="none" onRequestClose={onClose}>
      <Pressable
        ref={
          Platform.OS === 'web'
            ? (node) => {
                const el = node as unknown as HTMLElement | null
                if (el && typeof el.setAttribute === 'function') {
                  el.removeAttribute('tabindex')
                  el.setAttribute('aria-hidden', 'true')
                }
              }
            : undefined
        }
        focusable={false}
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        disabled={!visible}
        accessible={Platform.OS !== 'web'}
        accessibilityLabel={
          Platform.OS === 'web' ? undefined : t('components.pullDownMenu.close', 'Close menu')
        }
      />
      {placement ? (
        <PullDownMenuPanel
          visible={visible}
          placement={placement}
          align={align}
          accessibilityLabel={
            accessibilityLabel ?? inferredLabel ?? t('components.pullDownMenu.menu', 'Menu')
          }
        >
          <View
            ref={
              Platform.OS === 'web'
                ? (node) => {
                    const el = node as unknown as HTMLElement | null
                    menuContainerRef.current = el
                    if (el && typeof el.setAttribute === 'function') {
                      el.setAttribute('tabindex', '-1')
                    }
                  }
                : undefined
            }
            style={styles.menuClip}
          >
            <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
              {shown.map((group, groupIndex) => (
                <View
                  key={groupIndex}
                  style={
                    groupIndex > 0 &&
                    // Two single items read as one list: a hairline, not the band.
                    (group.length === 1 && shown[groupIndex - 1].length === 1
                      ? styles.itemDivider
                      : styles.groupGap)
                  }
                >
                  {group.map((action, index) => {
                    const Icon = action.icon
                    const tint = action.destructive ? colors.statusRed : colors.textPrimary
                    return (
                      <Pressable
                        key={action.id ?? action.label}
                        disabled={!visible || action.disabled || action.loading}
                        onPress={'onPress' in action ? () => press(action) : undefined}
                        accessibilityRole="menuitem"
                        accessibilityLabel={
                          action.status ? `${action.label}, ${action.status}` : action.label
                        }
                        accessibilityHint={action.hint}
                        accessibilityState={
                          action.checked === undefined ? undefined : { checked: action.checked }
                        }
                      >
                        {({ pressed }) => (
                          <MotionView
                            style={[
                              styles.item,
                              index > 0 && styles.itemDivider,
                              pressFeedbackStyle('row', pressed, {
                                fill: colors.translucentFill,
                                reduceMotion
                              }),
                              action.disabled && styles.itemDisabled
                            ]}
                          >
                            <View style={styles.labelBlock}>
                              <Text style={[styles.label, { color: tint }]} numberOfLines={1}>
                                {action.label}
                              </Text>
                              {/* No tooltips on a phone: a disabled item says why, a destructive one what it replaces. */}
                              {(action.disabled || action.destructive) && action.hint ? (
                                <Text style={styles.hint} numberOfLines={2}>
                                  {action.hint}
                                </Text>
                              ) : null}
                            </View>
                            {action.status ? (
                              <Text style={styles.status} numberOfLines={1}>
                                {action.status}
                              </Text>
                            ) : null}
                            {action.checked ? (
                              <Check size={17} color={tint} strokeWidth={2.2} />
                            ) : 'renderedIcon' in action ? (
                              action.renderedIcon
                            ) : 'renderIcon' in action && action.renderIcon ? (
                              action.renderIcon()
                            ) : (
                              Icon && <Icon size={17} color={tint} strokeWidth={2} />
                            )}
                          </MotionView>
                        )}
                      </Pressable>
                    )
                  })}
                </View>
              ))}
              {shownFooter ? (
                <View style={[styles.footer, shown.length > 0 && styles.footerDivider]}>
                  <Text style={styles.footerText} numberOfLines={1} accessibilityRole="text">
                    {shownFooter}
                  </Text>
                </View>
              ) : null}
            </ScrollView>
          </View>
        </PullDownMenuPanel>
      ) : null}
    </Modal>
  )
}

// Mounted only while placed, so a closed menu in every row of a list carries no motion state.
function PullDownMenuPanel({
  visible,
  placement,
  align,
  accessibilityLabel,
  children
}: {
  visible: boolean
  placement: PullDownMenuPlacement
  align: PullDownMenuProps['align']
  accessibilityLabel: string
  children: ReactNode
}) {
  const styles = useThemedStyles(stylesSheet)
  // Drawn small and clear first, then grows: its motion needs a drawn element to start from.
  const [drawn, setDrawn] = useState(false)
  const open = visible && drawn
  const fade = useMotionState(
    { opacity: open ? 1 : 0 },
    { duration: open ? menuOpen.opacityMs : menuClose.opacityMs, curve: EASE_OUT }
  )
  const grow = useMotionState(
    { scale: open ? 1 : visible ? menuOpen.fromScale : menuClose.toScale },
    { duration: open ? menuOpen.scaleMs : menuClose.opacityMs, curve: EASE_OUT }
  )
  const fadeRef = fade.ref
  const growRef = grow.ref
  const outerRef = useCallback(
    (node: unknown) => {
      fadeRef(node)
      setDrawn(node != null)
    },
    [fadeRef]
  )
  const menuRef = useCallback(
    (node: unknown) => {
      growRef(node)
      if (Platform.OS === 'web' && node && typeof (node as HTMLElement).setAttribute === 'function') {
        ;(node as HTMLElement).setAttribute('aria-label', accessibilityLabel)
      }
    },
    [accessibilityLabel, growRef]
  )
  return (
    <MotionView ref={outerRef} style={[styles.placed, placement, fade.style]}>
      <MotionView
        ref={menuRef}
        style={[
          styles.menu,
          { maxHeight: placement.maxHeight },
          // Grows out of the button it hangs from rather than from its own middle.
          {
            transformOrigin: `${'top' in placement ? 'top' : 'bottom'} ${align === 'center' ? 'center' : 'right'}`
          },
          grow.style
        ]}
        accessibilityRole="menu"
        accessibilityLabel={accessibilityLabel}
      >
        {children}
      </MotionView>
    </MotionView>
  )
}

const stylesSheet = themedStyleSheet((colors, scheme) => ({
  placed: { position: 'absolute' },
  // Casts the shadow without overflow: 'hidden', which clips CALayer shadows on iOS.
  menu: {
    borderRadius: radii.surface,
    backgroundColor: colors.sheetGroup,
    shadowColor: '#000',
    shadowOpacity: scheme === 'dark' ? 0.45 : 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12
  },
  // Clips pressed-row highlights and scroll content to the continuous rounded border.
  menuClip: {
    flexShrink: 1,
    borderRadius: radii.surface,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.floatingCardBorder
  },
  groupGap: {
    borderTopWidth: spacing.xsm,
    borderTopColor: colors.sheetSurface
  },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm
  },
  footerDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.separator
  },
  footerText: {
    ...type.sectionHeader,
    color: colors.textSecondary
  },
  item: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.lg
  },
  itemDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.separator
  },
  itemDisabled: {
    opacity: 0.4
  },
  labelBlock: {
    flexShrink: 1,
    gap: 2
  },
  label: {
    ...type.rowTitle,
    flexShrink: 1
  },
  hint: {
    color: colors.textSecondary,
    fontSize: typography.metaSize
  },
  status: {
    marginLeft: 'auto',
    flexShrink: 0,
    color: colors.textSecondary,
    fontSize: typography.metaSize,
    fontVariant: ['tabular-nums']
  }
}))
