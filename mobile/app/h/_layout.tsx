import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { View, PanResponder, Platform } from 'react-native'
import { useGlobalSearchParams, usePathname } from 'expo-router'
import { themedStyleSheet, useThemedStyles } from '../../src/theme/themed-styles'
import { useResponsiveLayout } from '../../src/layout/responsive-layout'
import { useFoldSplit } from '../../src/layout/use-fold-split'
import {
  HOST_SIDEBAR_DEFAULT_WIDTH,
  HOST_SIDEBAR_MAX_WIDTH,
  HOST_SIDEBAR_MIN_WIDTH,
  loadHostSidebarWidth,
  saveHostSidebarWidth
} from '../../src/storage/preferences'
import { HostProtocolGate } from '../../src/components/host-connection/HostProtocolGate'
import { useHostProfile } from '../../src/host-catalog/use-host-profile'
import { HostScreen } from '../../src/host-screen/HostScreen'
import { HostStack } from '../../src/navigation/host-stack'
import { HostSidebarRevealContext } from '../../src/layout/host-sidebar-reveal'
import { HostAreaServingContext } from '../../src/mobile-web-shell/host-gates/host-area-serving'
import { usePageOwnsHostArea } from '../../src/mobile-web-shell/routing/page-owns-host-area'
import { isOverlayPageRoute } from '../../src/new-workspace/overlay-page-route'
import { MobileDictationHostProvider } from '../../src/dictation/mobile-dictation-host'
import { MobileDictationPillLayer } from '../../src/dictation/MobileDictationPill'
import { hostIdFromPathname } from '../../src/navigation/route-param-reader'
import { restoreWebRouteFocusNow } from '../../src/navigation/web-route-focus'

// Keep the host index route as the default child when re-entering /h (e.g. via browser Back from /pair-scan).
export const unstable_settings = {
  initialRouteName: '[hostId]/index'
}

// Keep at least this much room for the detail pane when resizing the sidebar.
const MIN_DETAIL_WIDTH = 320
const RESIZE_EDGE_WIDTH = 24
const WEB_SIDEBAR_DEFAULT_WIDTH = 300
const KEYBOARD_RESIZE_STEP = 16
const KEYBOARD_RESIZE_FAST_STEP = 48

// Clamp restored sidebar width to current window so a smaller device retains usable detail space.
function clampSidebarToWindow(width: number, windowWidth: number): number {
  const hardMax = Math.max(
    HOST_SIDEBAR_MIN_WIDTH,
    Math.min(HOST_SIDEBAR_MAX_WIDTH, windowWidth - MIN_DETAIL_WIDTH)
  )
  return Math.min(hardMax, Math.max(HOST_SIDEBAR_MIN_WIDTH, Math.round(width)))
}

function WebSidebarResizeHandle({
  width,
  minWidth,
  maxWidth,
  onResize,
  onCommit
}: {
  width: number
  minWidth: number
  maxWidth: number
  onResize: (next: number) => void
  onCommit: (next: number) => void
}) {
  const styles = useThemedStyles(stylesSheet)
  const [hovered, setHovered] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [focused, setFocused] = useState(false)
  const handleRef = useRef<HTMLDivElement | null>(null)
  const latestRef = useRef({ width, minWidth, maxWidth, onResize, onCommit })
  latestRef.current = { width, minWidth, maxWidth, onResize, onCommit }

  useEffect(() => {
    const el = handleRef.current
    if (!el) return
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return
      event.preventDefault()
      const startX = event.clientX
      const startWidth = latestRef.current.width
      setDragging(true)
      const prevCursor = document.body.style.cursor
      const prevSelect = document.body.style.userSelect
      document.body.style.cursor = 'col-resize'
      document.body.style.userSelect = 'none'
      let lastWidth = startWidth
      const onPointerMove = (moveEvent: PointerEvent) => {
        const { minWidth: min, maxWidth: max, onResize: resize } = latestRef.current
        const next = Math.min(
          max,
          Math.max(min, Math.round(startWidth + (moveEvent.clientX - startX)))
        )
        lastWidth = next
        resize(next)
      }
      const onPointerUp = () => {
        setDragging(false)
        document.body.style.cursor = prevCursor
        document.body.style.userSelect = prevSelect
        window.removeEventListener('pointermove', onPointerMove)
        window.removeEventListener('pointerup', onPointerUp)
        latestRef.current.onCommit(lastWidth)
      }
      window.addEventListener('pointermove', onPointerMove)
      window.addEventListener('pointerup', onPointerUp)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      const {
        width: cur,
        minWidth: min,
        maxWidth: max,
        onResize: resize,
        onCommit: commit
      } = latestRef.current
      const step = event.shiftKey ? KEYBOARD_RESIZE_FAST_STEP : KEYBOARD_RESIZE_STEP
      let next: number | null = null
      if (event.key === 'ArrowRight') next = Math.min(max, cur + step)
      else if (event.key === 'ArrowLeft') next = Math.max(min, cur - step)
      else if (event.key === 'Home') next = min
      else if (event.key === 'End') next = max
      if (next !== null) {
        event.preventDefault()
        resize(next)
        commit(next)
      }
    }
    const onEnter = () => setHovered(true)
    const onLeave = () => setHovered(false)
    const onFocus = () => setFocused(true)
    const onBlur = () => setFocused(false)
    el.addEventListener('pointerdown', onPointerDown)
    el.addEventListener('keydown', onKeyDown)
    el.addEventListener('pointerenter', onEnter)
    el.addEventListener('pointerleave', onLeave)
    el.addEventListener('focus', onFocus)
    el.addEventListener('blur', onBlur)
    return () => {
      el.removeEventListener('pointerdown', onPointerDown)
      el.removeEventListener('keydown', onKeyDown)
      el.removeEventListener('pointerenter', onEnter)
      el.removeEventListener('pointerleave', onLeave)
      el.removeEventListener('focus', onFocus)
      el.removeEventListener('blur', onBlur)
    }
  }, [])

  const active = hovered || dragging || focused
  return (
    <View
      ref={(node) => {
        const el = node as unknown as HTMLDivElement | null
        handleRef.current = el
        if (el) {
          el.setAttribute('role', 'separator')
          el.setAttribute('aria-orientation', 'vertical')
          el.setAttribute('aria-label', 'Resize sidebar')
          el.setAttribute('aria-valuemin', String(minWidth))
          el.setAttribute('aria-valuemax', String(maxWidth))
          el.setAttribute('aria-valuenow', String(width))
          el.setAttribute('tabindex', '0')
          el.setAttribute('title', 'Drag or use Left/Right arrows to resize sidebar')
        }
      }}
      style={styles.webResizeHandle}
    >
      <View style={[styles.webResizeIndicator, active && styles.webResizeIndicatorActive]} />
    </View>
  )
}

export default function HostGroupLayout() {
  const styles = useThemedStyles(stylesSheet)
  // Wide layout = tablet/foldable canvas (see responsive-layout-metrics).
  const { isWideLayout, width: windowWidth } = useResponsiveLayout()
  const { hostId: routeHostId } = useGlobalSearchParams<{ hostId?: string }>()
  const pathname = usePathname()
  const rawHostId = routeHostId ?? hostIdFromPathname(pathname)
  // Latch hostId while /h is hidden behind root routes (/connection-log, /settings) so returning never unmounts the sidebar or flashes HostProtocolGate.
  const lastHostIdRef = useRef<string | undefined>(rawHostId)
  if (rawHostId) {
    lastHostIdRef.current = rawHostId
  }
  const hostId = rawHostId ?? (pathname.startsWith('/h/') ? undefined : lastHostIdRef.current)
  const overlayRoute = isOverlayPageRoute(pathname)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  // Keep the chosen width and clamp it per window, so a narrow pose (fold, rotation) never shrinks it for good.
  const [chosenSidebarWidth, setSidebarWidth] = useState(
    Platform.OS === 'web' ? WEB_SIDEBAR_DEFAULT_WIDTH : HOST_SIDEBAR_DEFAULT_WIDTH
  )
  const sidebarWidth = clampSidebarToWindow(chosenSidebarWidth, windowWidth)
  const maxSidebarWidth = Math.max(
    HOST_SIDEBAR_MIN_WIDTH,
    Math.min(HOST_SIDEBAR_MAX_WIDTH, windowWidth - MIN_DETAIL_WIDTH)
  )

  // Refs keep once-created PanResponder handlers reading current widths.
  const widthRef = useRef(sidebarWidth)
  widthRef.current = sidebarWidth
  const windowWidthRef = useRef(windowWidth)
  windowWidthRef.current = windowWidth
  const dragStartRef = useRef(sidebarWidth)

  useEffect(() => {
    let stale = false
    void loadHostSidebarWidth().then((saved) => {
      if (!stale) {
        // On desktop web, keep the sleeker 300px default unless the user saved a custom width.
        if (Platform.OS === 'web' && saved === HOST_SIDEBAR_DEFAULT_WIDTH) {
          return
        }
        setSidebarWidth(saved)
      }
    })
    return () => {
      stale = true
    }
  }, [])

  const pendingSidebarFocusCleanupRef = useRef<(() => void) | null>(null)
  const focusSidebarToggle = useCallback((testId: 'sidebar-show-button' | 'sidebar-hide-button') => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      return
    }
    pendingSidebarFocusCleanupRef.current?.()
    pendingSidebarFocusCleanupRef.current = null
    const tryFocus = (): boolean => {
      const target = document.querySelector<HTMLElement>(`[data-testid="${testId}"]`)
      if (!target || target.getClientRects().length === 0) {
        return false
      }
      target.focus()
      return document.activeElement === target
    }
    let cancelled = false
    let observer: MutationObserver | null = null
    let timer: ReturnType<typeof setTimeout> | null = null
    const cleanup = () => {
      cancelled = true
      observer?.disconnect()
      observer = null
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
    }
    pendingSidebarFocusCleanupRef.current = cleanup
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (cancelled || tryFocus()) {
          cleanup()
          return
        }
        // While host connection gate is still pending, wait until the toggle mounts and claim focus if still on body.
        if (typeof MutationObserver !== 'undefined' && document.body) {
          observer = new MutationObserver(() => {
            if (cancelled) {
              return
            }
            const active = document.activeElement
            const focusLost = !active || active === document.body || active === document.documentElement
            if (focusLost && tryFocus()) {
              cleanup()
            }
          })
          observer.observe(document.body, { childList: true, subtree: true })
          timer = setTimeout(cleanup, 4000)
        }
      })
    })
  }, [])
  useEffect(() => () => pendingSidebarFocusCleanupRef.current?.(), [])
  const hideSidebar = useCallback(() => {
    setSidebarOpen(false)
    focusSidebarToggle('sidebar-show-button')
  }, [focusSidebarToggle])
  const revealSidebar = useCallback(() => {
    setSidebarOpen(true)
    focusSidebarToggle('sidebar-hide-button')
  }, [focusSidebarToggle])
  const [hostAreaServing, setHostAreaServing] = useState(false)
  const pageOwnsHostArea = usePageOwnsHostArea()
  const hostProfile = useHostProfile(hostId ?? '')
  // Suppress the sidebar on web when the deep-linked hostId is not paired so only one recovery view renders.
  const hostPairedOnWeb = Platform.OS !== 'web' || hostProfile !== null
  // One owner: the page only with its init fact; natively all but a host route its page is serving.
  const sidebarDrawnHere =
    Platform.OS === 'web' ? pageOwnsHostArea : !(pathname === `/h/${hostId}` && hostAreaServing)
  const showSidebar = isWideLayout && !!hostId && sidebarDrawnHere && hostPairedOnWeb
  const detailHasContent = !!hostId && pathname !== `/h/${hostId}`
  // Book posture: the sidebar takes the half before the fold and the detail the half after it, so
  // the terminal never runs across the crease.
  const foldSplit = useFoldSplit()
  const foldSidebarWidth =
    showSidebar &&
    foldSplit?.axis === 'vertical' &&
    foldSplit.start >= HOST_SIDEBAR_MIN_WIDTH &&
    foldSplit.size - foldSplit.end >= MIN_DETAIL_WIDTH
      ? foldSplit.start
      : null
  const foldGap = foldSidebarWidth === null || !foldSplit ? 0 : foldSplit.end - foldSplit.start
  const canCollapseSidebar = showSidebar && detailHasContent && foldSidebarWidth === null

  // Base host detail is a placeholder; hiding its sidebar would leave nothing useful.
  useEffect(() => {
    if (showSidebar && !detailHasContent) {
      setSidebarOpen(true)
    }
  }, [detailHasContent, showSidebar])

  // Desktop web shortcuts: Cmd/Ctrl+B toggles sidebar; Cmd/Ctrl+K focuses sidebar search.
  useEffect(() => {
    if (Platform.OS !== 'web' || !showSidebar || typeof window === 'undefined') {
      return
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) {
        return
      }
      if (document.querySelector('[role="dialog"][aria-modal="true"], [role="menu"]')) {
        return
      }
      const key = event.key.toLowerCase()
      if (key === 'b' && canCollapseSidebar) {
        event.preventDefault()
        setSidebarOpen((open) => {
          const next = !open
          focusSidebarToggle(next ? 'sidebar-hide-button' : 'sidebar-show-button')
          return next
        })
      } else if (key === 'k') {
        event.preventDefault()
        setSidebarOpen(true)
        requestAnimationFrame(() => {
          const input = document.querySelector<HTMLInputElement>(
            'input[data-orca-search-input="true"], input[type="search"], input[aria-label*="Search" i], input[placeholder*="Search" i], input[placeholder*="搜索"]'
          )
          input?.focus()
        })
      }
    }
    // Capture phase so RNW TextInput's bubble-phase stopPropagation cannot block global chords.
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [canCollapseSidebar, focusSidebarToggle, showSidebar])

  // Move focus into the detail pane when navigating from sidebar controls to a host sub-screen (Tasks, Automations, Accounts, etc.).
  const detailDomRef = useRef<HTMLElement | null>(null)
  const prevDetailPathRef = useRef<string | null>(null)
  const useIsomorphicLayoutEffect = Platform.OS === 'web' ? useLayoutEffect : useEffect
  useIsomorphicLayoutEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      return
    }
    const prev = prevDetailPathRef.current
    prevDetailPathRef.current = pathname
    if (overlayRoute) {
      return
    }
    if (!detailHasContent) {
      // Returned from a host detail route (Tasks, Automations, Accounts, Edit) or root route (/connection-log) back to the base host view.
      return restoreWebRouteFocusNow('host')
    }
    if (!prev) {
      // Standalone web root uses <Slot />, so returning from /connection-log remounts /h fresh; restore pending focus before paint.
      const hostRestore = restoreWebRouteFocusNow('host')
      if (hostRestore) {
        return hostRestore
      }
      const sessionRestore = pathname.includes('/session/')
        ? restoreWebRouteFocusNow('session')
        : undefined
      if (sessionRestore) {
        return sessionRestore
      }
      return
    }
    if (prev === pathname) {
      return
    }
    if (pathname.includes('/session/')) {
      const sessionRestore = restoreWebRouteFocusNow('session')
      if (sessionRestore) {
        return sessionRestore
      }
      if (!prev.startsWith('/h/')) {
        const hostRestore = restoreWebRouteFocusNow('host')
        if (hostRestore) {
          return hostRestore
        }
      }
    } else if (!prev.startsWith('/h/')) {
      const hostRestore = restoreWebRouteFocusNow('host')
      if (hostRestore) {
        return hostRestore
      }
    }
    let disposed = false
    let observer: MutationObserver | null = null
    const timers: ReturnType<typeof setTimeout>[] = []
    const frames: number[] = []
    const cleanup = () => {
      if (disposed) {
        return
      }
      disposed = true
      observer?.disconnect()
      observer = null
      for (const frame of frames) {
        cancelAnimationFrame(frame)
      }
      for (const timer of timers) {
        clearTimeout(timer)
      }
      window.removeEventListener('pointerdown', cleanup, true)
      window.removeEventListener('keydown', cleanup, true)
    }
    const focusDetail = (): boolean => {
      if (disposed) {
        return true
      }
      if (document.querySelector('[role="dialog"][aria-modal="true"], [role="menu"]')) {
        return false
      }
      const detail = detailDomRef.current
      if (!detail) {
        return false
      }
      const active = document.activeElement
      if (active instanceof HTMLElement && detail.contains(active) && active !== detail) {
        cleanup()
        return true
      }
      const selector =
        'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [role="button"]:not([aria-disabled="true"]), [role="tab"]:not([aria-disabled="true"]), [tabindex]:not([tabindex="-1"])'
      const candidate = Array.from(detail.querySelectorAll<HTMLElement>(selector)).find(
        (el) =>
          el.isConnected &&
          el.getClientRects().length > 0 &&
          el.getAttribute('aria-hidden') !== 'true' &&
          !el.closest('[aria-hidden="true"], [inert]')
      )
      if (!candidate) {
        return false
      }
      candidate.focus()
      if (document.activeElement === candidate) {
        cleanup()
        return true
      }
      return false
    }
    frames.push(
      requestAnimationFrame(() => {
        if (disposed) {
          return
        }
        window.addEventListener('pointerdown', cleanup, true)
        window.addEventListener('keydown', cleanup, true)
        frames.push(
          requestAnimationFrame(() => {
            if (!focusDetail() && typeof MutationObserver !== 'undefined' && detailDomRef.current) {
              observer = new MutationObserver(() => {
                focusDetail()
              })
              observer.observe(detailDomRef.current, { childList: true, subtree: true })
              timers.push(setTimeout(cleanup, 2000))
            }
          })
        )
      })
    )
    return cleanup
  }, [detailHasContent, overlayRoute, pathname])

  // Use an overlaid leaf drag handle: Android ScrollView/FlatList captures touches before a parent PanResponder.
  // Claim start/capture because nothing lies beneath the handle; keep it off the sidebar container.
  const resizer = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        dragStartRef.current = widthRef.current
      },
      onPanResponderMove: (_evt, g) => {
        setSidebarWidth(clampSidebarToWindow(dragStartRef.current + g.dx, windowWidthRef.current))
      },
      onPanResponderRelease: () => {
        void saveHostSidebarWidth(widthRef.current)
      },
      onPanResponderTerminate: () => {
        void saveHostSidebarWidth(widthRef.current)
      }
    })
  ).current

  // Keep detail Stack at a stable tree position so fold/rotation cannot remount navigation.
  return (
    <HostProtocolGate hostId={hostId} transparentWhilePending={overlayRoute}>
      {/* One dictation per host document, outliving the session screen that started it. */}
      <MobileDictationHostProvider>
        <View style={[styles.row, overlayRoute && styles.transparent]}>
          {showSidebar && (sidebarOpen || foldSidebarWidth !== null) ? (
            <View style={[styles.sidebar, { width: foldSidebarWidth ?? sidebarWidth }]}>
              <HostScreen
                embedded
                hostId={hostId}
                onHideSidebar={canCollapseSidebar ? hideSidebar : undefined}
              />
              {/* Edge drag handle captures Android gestures above the list; on web render an accessible desktop splitter. */}
              {foldSidebarWidth === null ? (
                Platform.OS === 'web' ? (
                  <WebSidebarResizeHandle
                    width={sidebarWidth}
                    minWidth={HOST_SIDEBAR_MIN_WIDTH}
                    maxWidth={maxSidebarWidth}
                    onResize={(next) => setSidebarWidth(next)}
                    onCommit={(next) => void saveHostSidebarWidth(next)}
                  />
                ) : (
                  <View style={styles.resizeHandle} {...resizer.panHandlers} />
                )
              ) : null}
            </View>
          ) : null}
          {foldGap > 0 ? <View style={{ width: foldGap }} /> : null}
          <View
            ref={
              Platform.OS === 'web'
                ? (node) => {
                    detailDomRef.current = node as unknown as HTMLElement | null
                  }
                : undefined
            }
            style={styles.detail}
          >
            <HostAreaServingContext.Provider value={setHostAreaServing}>
              <HostSidebarRevealContext.Provider
                value={
                  showSidebar && !sidebarOpen && foldSidebarWidth === null ? revealSidebar : null
                }
              >
                <HostStack animation={showSidebar ? 'none' : 'default'} />
              </HostSidebarRevealContext.Provider>
            </HostAreaServingContext.Provider>
          </View>
        </View>
        <MobileDictationPillLayer />
      </MobileDictationHostProvider>
    </HostProtocolGate>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  row: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: colors.bgBase
  },
  transparent: {
    backgroundColor: 'transparent'
  },
  sidebar: {
    borderRightWidth: 1,
    borderRightColor: colors.borderSubtle
  },
  // Elevated edge strip must sit above list to own Android drags.
  resizeHandle: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: RESIZE_EDGE_WIDTH,
    zIndex: 20,
    elevation: 20
  },
  webResizeHandle: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: -5,
    width: 10,
    zIndex: 20,
    alignItems: 'center',
    justifyContent: 'center'
  },
  webResizeIndicator: {
    width: 2,
    height: '100%',
    backgroundColor: 'transparent'
  },
  webResizeIndicatorActive: {
    backgroundColor: colors.accentBlue
  },
  detail: {
    flex: 1,
    minWidth: 0
  }
}))
