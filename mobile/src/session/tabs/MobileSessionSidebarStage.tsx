import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
  type HostInstance,
  type ViewStyle
} from 'react-native'
import { GestureDetector } from 'react-native-gesture-handler'
import Animated, { useAnimatedStyle } from 'react-native-reanimated'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import {
  SIDEBAR_DOCKED_WIDTH,
  SIDEBAR_PEEK,
  type MobileSessionSidebar
} from './use-mobile-session-sidebar'

// The session's corner in card space: 40 pt on screen at the card's 0.9 scale, near the display's own.
const CARD_RADIUS = 44
const CARD_SHRINK = 0.1
// The panel's content drifts in this far as it's revealed, so it reads as uncovered rather than pushed.
const PANEL_DRIFT = 32
const VEIL_OPACITY = 0.1
// Under Reduce Motion the card stays put and this scrim dims the strip of it still showing.
const REDUCED_SCRIM_OPACITY = 0.3

// RN Web passes CSS willChange through to the DOM; ViewStyle doesn't name it.
type WebLayerStyle = ViewStyle & { willChange?: string }
const webLayer = (willChange: string): WebLayerStyle =>
  Platform.OS === 'web' ? { willChange } : {}

/**
 * The session as a card over the sidebar: opening slides it left and shrinks it until only its
 * left 80 pt shows; the sidebar lies still beneath. Wide screens dock the sidebar as a column.
 */
export function MobileSessionSidebarStage({
  sidebar,
  panel,
  cardLabel,
  children
}: {
  sidebar: MobileSessionSidebar
  panel: ReactNode
  /** What a screen reader hears for the card while the sidebar is open. */
  cardLabel: string
  children: ReactNode
}) {
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  const { progress, width, reducedMotion: reduced, docked, shown, open } = sidebar
  const moves = !docked && !reduced
  const cardStyle = useAnimatedStyle(() => {
    if (!moves || !shown) {
      return { transform: [] }
    }
    const p = progress.value
    if (p <= 0) {
      return { transform: [{ translateX: 0 }, { scale: 1 }] }
    }
    const w = width.value
    const scale = 1 - CARD_SHRINK * Math.min(p, 1)
    const right = w - (w - SIDEBAR_PEEK) * p
    return {
      transform: [{ translateX: right - (w / 2) * (1 + scale) }, { scale }]
    }
  }, [progress, width, moves, shown])
  const shadowStyle = useAnimatedStyle(() => {
    const p = progress.value
    const w = width.value
    const scale = 1 - CARD_SHRINK * Math.min(p, 1)
    const right = w - (w - SIDEBAR_PEEK) * p
    return {
      opacity: Math.min(p, 1),
      transform: [{ translateX: right - (w / 2) * (1 + scale) }, { scale }]
    }
  }, [progress, width])
  const veilStyle = useAnimatedStyle(
    () => ({ opacity: VEIL_OPACITY * Math.min(progress.value, 1) }),
    [progress]
  )
  const panelStyle = useAnimatedStyle(() => {
    const p = Math.min(progress.value, 1)
    return reduced ? { opacity: p } : { transform: [{ translateX: (1 - p) * PANEL_DRIFT }] }
  }, [progress, reduced])
  const scrimStyle = useAnimatedStyle(
    () => ({ opacity: REDUCED_SCRIM_OPACITY * Math.min(progress.value, 1) }),
    [progress]
  )

  const aside = open && !docked
  const inertRef = useRef<HostInstance>(null)
  const stageDomRef = useRef<HTMLElement | null>(null)
  const panelDomRef = useRef<HTMLElement | null>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const wasAsideRef = useRef(false)
  const closeSidebarRef = useRef(sidebar.close)
  closeSidebarRef.current = sidebar.close
  const useIsomorphicLayoutEffect = Platform.OS === 'web' ? useLayoutEffect : useEffect

  useIsomorphicLayoutEffect(() => {
    const node: unknown = inertRef.current
    const FOCUSABLE_SELECTOR =
      'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [role="button"]:not([aria-disabled="true"]), [role="tab"]:not([aria-disabled="true"]), [tabindex]:not([tabindex="-1"])'
    const getFocusables = (panelEl: HTMLElement): HTMLElement[] =>
      Array.from(panelEl.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) =>
          el.isConnected &&
          el.getClientRects().length > 0 &&
          el.getAttribute('aria-hidden') !== 'true' &&
          !el.closest('[aria-hidden="true"], [inert]')
      )
    const activatePanelDialog = () => {
      const panelEl = panelDomRef.current
      if (!panelEl) {
        return
      }
      panelEl.inert = false
      panelEl.removeAttribute('aria-hidden')
      panelEl.setAttribute('role', 'dialog')
      panelEl.setAttribute('aria-modal', 'true')
      panelEl.setAttribute('aria-label', t('session.sidebar.tabsTitle', 'Session tabs'))
      panelEl.setAttribute('tabindex', '-1')
      const active = document.activeElement
      if (!(active instanceof HTMLElement && panelEl.contains(active))) {
        const first = getFocusables(panelEl)[0]
        if (first) {
          first.focus()
        } else {
          panelEl.focus()
        }
      }
    }
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      if (aside && !wasAsideRef.current) {
        const active = document.activeElement
        if (
          active instanceof HTMLElement &&
          active !== document.body &&
          active !== document.documentElement
        ) {
          previousFocusRef.current = active
        }
      }
      if (aside) {
        // Move focus into the dialog synchronously BEFORE inerting the card and outside siblings so no frame observes focus in an inert subtree.
        activatePanelDialog()
      }
    }
    if (typeof HTMLElement !== 'undefined' && node instanceof HTMLElement) {
      node.inert = aside
    }
    const closingAside = !aside && wasAsideRef.current
    wasAsideRef.current = aside
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      return undefined
    }
    if (closingAside) {
      // Clear dialog semantics and inert the exiting panel synchronously so rapid modal closes never restore focus into an unmounting sidebar.
      const toRestore = previousFocusRef.current
      previousFocusRef.current = null
      const exitingPanel = panelDomRef.current
      if (exitingPanel) {
        const active = document.activeElement
        if (active instanceof HTMLElement && exitingPanel.contains(active)) {
          // Move focus out synchronously before marking exitingPanel inert so no animation frame observes focus inside an inert subtree.
          const openSheet = Array.from(
            document.querySelectorAll<HTMLElement>('[data-testid="bottom-drawer-sheet"]')
          ).find((el) => !el.closest('[aria-hidden="true"], [inert]') && el.getClientRects().length > 0)
          if (openSheet) {
            const sheetTarget =
              Array.from(
                openSheet.querySelectorAll<HTMLElement>(
                  'button:not([disabled]):not([tabindex="-1"]), [role="button"]:not([aria-disabled="true"]):not([tabindex="-1"]), [role="radio"]:not([aria-disabled="true"]):not([tabindex="-1"]), input:not([disabled])'
                )
              ).find((el) => el.getClientRects().length > 0) ?? openSheet
            sheetTarget.focus()
          } else {
            const candidate =
              toRestore &&
              toRestore.isConnected &&
              toRestore !== document.body &&
              toRestore !== document.documentElement &&
              !exitingPanel.contains(toRestore)
                ? toRestore
                : document.querySelector<HTMLElement>(
                    '[data-testid="session-tabs-toggle-button"], [aria-controls="orca-session-tab-sidebar"]'
                  )
            if (candidate && candidate.getClientRects().length > 0) {
              candidate.focus()
            }
          }
        }
        exitingPanel.inert = true
        exitingPanel.setAttribute('aria-hidden', 'true')
        exitingPanel.removeAttribute('role')
        exitingPanel.removeAttribute('aria-modal')
        exitingPanel.removeAttribute('aria-label')
        exitingPanel.removeAttribute('tabindex')
      }
      let cancelled = false
      const timers: ReturnType<typeof setTimeout>[] = []
      const frames: number[] = []
      const stop = () => {
        cancelled = true
        for (const f of frames) {
          cancelAnimationFrame(f)
        }
        for (const id of timers) {
          clearTimeout(id)
        }
        window.removeEventListener('pointerdown', stop, true)
        window.removeEventListener('keydown', stop, true)
      }
      const tryRestore = (): boolean => {
        if (cancelled) {
          return true
        }
        if (document.querySelector('[role="dialog"][aria-modal="true"], [role="menu"]')) {
          return false
        }
        const candidate =
          toRestore &&
          toRestore.isConnected &&
          toRestore !== document.body &&
          toRestore !== document.documentElement
            ? toRestore
            : document.querySelector<HTMLElement>(
                '[data-testid="session-tabs-toggle-button"], [aria-controls="orca-session-tab-sidebar"]'
              )
        if (
          !candidate ||
          candidate.getClientRects().length === 0 ||
          candidate.closest('[aria-hidden="true"], [inert]')
        ) {
          return false
        }
        candidate.focus()
        return document.activeElement === candidate
      }
      frames.push(
        requestAnimationFrame(() => {
          if (cancelled) {
            return
          }
          window.addEventListener('pointerdown', stop, true)
          window.addEventListener('keydown', stop, true)
          frames.push(
            requestAnimationFrame(() => {
              if (tryRestore()) {
                stop()
                return
              }
              timers.push(
                setTimeout(() => {
                  if (tryRestore()) {
                    stop()
                  }
                }, 120)
              )
              timers.push(
                setTimeout(() => {
                  tryRestore()
                  stop()
                }, 360)
              )
            })
          )
        })
      )
      return stop
    }
    if (!aside) {
      return undefined
    }
    // Inert every sibling subtree outside this stage (including the Host sidebar) so clicks and AT cannot reach behind the modal.
    const savedOutside: Array<{
      el: HTMLElement
      inert: boolean
      ariaHidden: string | null
    }> = []
    let cursor: HTMLElement | null = stageDomRef.current
    while (cursor && cursor !== document.body) {
      const parent: HTMLElement | null = cursor.parentElement
      if (parent) {
        for (const sibling of Array.from(parent.children)) {
          if (
            sibling !== cursor &&
            sibling instanceof HTMLElement &&
            !sibling.hasAttribute('data-orca-session-tabs-backdrop')
          ) {
            savedOutside.push({
              el: sibling,
              inert: sibling.inert,
              ariaHidden: sibling.getAttribute('aria-hidden')
            })
            sibling.inert = true
            sibling.setAttribute('aria-hidden', 'true')
          }
        }
      }
      cursor = parent
    }
    // Fixed backdrop covering the viewport left of the modal panel (Host sidebar + peek strip) so pointer clicks dismiss instead of clicking through.
    const backdrop = document.createElement('div')
    backdrop.setAttribute('data-orca-session-tabs-backdrop', 'true')
    backdrop.setAttribute('aria-hidden', 'true')
    Object.assign(backdrop.style, {
      position: 'fixed',
      top: '0',
      left: '0',
      bottom: '0',
      width: '0px',
      background: 'rgba(0, 0, 0, 0.22)',
      zIndex: '50'
    })
    const syncBackdropWidth = () => {
      const stageEl = stageDomRef.current
      const leftEdge = stageEl
        ? stageEl.getBoundingClientRect().left + SIDEBAR_PEEK
        : SIDEBAR_PEEK
      backdrop.style.width = `${Math.max(0, Math.round(leftEdge))}px`
    }
    const onBackdropPointerDown = (event: PointerEvent) => {
      event.preventDefault()
      event.stopPropagation()
      closeSidebarRef.current()
    }
    backdrop.addEventListener('pointerdown', onBackdropPointerDown, true)
    const rootEl = document.getElementById('root')
    if (rootEl && rootEl.parentElement) {
      rootEl.after(backdrop)
    } else {
      document.body.appendChild(backdrop)
    }
    syncBackdropWidth()
    window.addEventListener('resize', syncBackdropWidth)

    const frame = requestAnimationFrame(() => {
      syncBackdropWidth()
      activatePanelDialog()
    })
    const onKeyDown = (event: KeyboardEvent) => {
      const panelEl = panelDomRef.current
      if (!panelEl) {
        return
      }
      // Yield to any higher-priority dialog/menu opened from inside the overlay sidebar.
      const topOverlay = Array.from(
        document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"], [role="menu"]')
      ).filter((el) => el !== panelEl && el.getClientRects().length > 0)
      if (topOverlay.length > 0) {
        return
      }
      if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented) {
        event.preventDefault()
        event.stopPropagation()
        closeSidebarRef.current()
        return
      }
      if (event.key !== 'Tab') {
        return
      }
      const focusables = getFocusables(panelEl)
      if (focusables.length === 0) {
        event.preventDefault()
        panelEl.focus()
        return
      }
      const active = document.activeElement as HTMLElement | null
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (event.shiftKey) {
        if (!active || !panelEl.contains(active) || active === first || active === panelEl) {
          event.preventDefault()
          last?.focus()
        }
      } else if (!active || !panelEl.contains(active) || active === last) {
        event.preventDefault()
        first?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('resize', syncBackdropWidth)
      backdrop.removeEventListener('pointerdown', onBackdropPointerDown, true)
      backdrop.remove()
      for (const saved of savedOutside) {
        saved.el.inert = saved.inert
        if (saved.ariaHidden === null) {
          saved.el.removeAttribute('aria-hidden')
        } else {
          saved.el.setAttribute('aria-hidden', saved.ariaHidden)
        }
      }
    }
  }, [aside, t])
  // Keyed, so Reduce Motion lifting the panel over the card moves it without remounting the session.
  const panelLayer = shown ? (
    <Animated.View
      key="panel"
      ref={
        Platform.OS === 'web'
          ? (node: unknown) => {
              const el = node as HTMLElement | null
              panelDomRef.current = el
              if (el && typeof el.setAttribute === 'function') {
                if (aside) {
                  el.inert = false
                  el.removeAttribute('aria-hidden')
                  el.setAttribute('role', 'dialog')
                  el.setAttribute('aria-modal', 'true')
                  el.setAttribute('aria-label', t('session.sidebar.tabsTitle', 'Session tabs'))
                  el.setAttribute('tabindex', '-1')
                } else {
                  if (docked) {
                    el.inert = false
                    el.removeAttribute('aria-hidden')
                  } else {
                    el.inert = true
                    el.setAttribute('aria-hidden', 'true')
                  }
                  el.removeAttribute('role')
                  el.removeAttribute('aria-modal')
                  el.removeAttribute('aria-label')
                  el.removeAttribute('tabindex')
                }
              }
            }
          : undefined
      }
      nativeID="orca-session-tab-sidebar"
      style={[
        docked ? styles.docked : [styles.panel, reduced && styles.panelOver],
        !docked && panelStyle
      ]}
      accessibilityViewIsModal={aside}
      aria-modal={aside ? true : undefined}
    >
      {panel}
    </Animated.View>
  ) : null
  return (
    <View
      ref={
        Platform.OS === 'web'
          ? (node: unknown) => {
              stageDomRef.current = node as HTMLElement | null
            }
          : undefined
      }
      style={[styles.stage, docked && styles.stageDocked]}
      onLayout={(event) => sidebar.onStageLayout(event.nativeEvent.layout.width)}
    >
      {/* Docked, the panel comes first so row-reverse puts it on the right. */}
      {reduced && !docked ? null : panelLayer}
      {shown && moves ? (
        <Animated.View key="shadow" pointerEvents="none" style={[styles.shadow, shadowStyle]} />
      ) : null}
      <Animated.View
        key="card"
        style={[styles.card, shown && moves && styles.cardAside, cardStyle]}
      >
        {/* Live but out of reach while aside: no focus, no screen reader, no touches. */}
        <View ref={inertRef} style={styles.cardContent} aria-hidden={aside || undefined}>
          {children}
        </View>
        {shown && moves ? (
          <Animated.View pointerEvents="none" style={[styles.veil, veilStyle]} />
        ) : null}
      </Animated.View>
      {reduced && shown && !docked ? (
        <>
          <Animated.View key="scrim" pointerEvents="none" style={[styles.scrim, scrimStyle]} />
          {panelLayer}
        </>
      ) : null}
      {aside && Platform.OS !== 'web' ? (
        // The strip of card still showing: a tap or a drag brings the session back.
        <GestureDetector gesture={sidebar.cardDrag} touchAction="pan-y">
          <Pressable
            style={styles.cover}
            accessibilityRole="button"
            accessibilityLabel={t('session.sidebar.backTo', 'Back to {{title}}', {
              title: cardLabel
            })}
            onPress={() => {
              if (!sidebar.tapIsDragEnd()) {
                sidebar.close()
              }
            }}
          />
        </GestureDetector>
      ) : null}
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors, scheme) => {
  const dark = scheme === 'dark'
  // The ground under the card: the panel colour dark, the off-white raised colour light.
  const ground = dark ? colors.bgPanel : colors.bgRaised
  return {
    stage: { flex: 1, backgroundColor: ground, overflow: 'hidden' },
    stageDocked: { flexDirection: 'row-reverse' },
    card: { flex: 1, backgroundColor: colors.bgBase },
    cardContent: { flex: 1 },
    cover: { position: 'absolute', top: 0, bottom: 0, left: 0, width: SIDEBAR_PEEK },
    cardAside: {
      overflow: 'hidden',
      borderRadius: CARD_RADIUS,
      ...webLayer('transform')
    },
    panel: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: SIDEBAR_PEEK,
      ...webLayer('transform')
    },
    panelOver: { backgroundColor: ground, ...webLayer('opacity') },
    docked: {
      width: SIDEBAR_DOCKED_WIDTH,
      backgroundColor: ground,
      borderLeftWidth: StyleSheet.hairlineWidth,
      borderLeftColor: colors.borderSubtle
    },
    // A shadow drawn once and faded with the card, never animated itself.
    shadow: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      borderRadius: CARD_RADIUS,
      backgroundColor: colors.bgBase,
      shadowColor: '#000000',
      shadowOpacity: dark ? 0.55 : 0.14,
      shadowRadius: dark ? 48 : 40,
      shadowOffset: { width: 0, height: dark ? 18 : 14 },
      // A faint rim so a black card parts from a near-black ground.
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: dark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(0, 0, 0, 0.06)',
      ...webLayer('transform, opacity')
    },
    veil: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: '#000000',
      ...webLayer('opacity')
    },
    scrim: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      width: SIDEBAR_PEEK,
      backgroundColor: '#000000'
    }
  }
})
