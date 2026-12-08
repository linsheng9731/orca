import { useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { Platform } from 'react-native'

const useIsomorphicLayoutEffect = Platform.OS === 'web' ? useLayoutEffect : useEffect

function routeKeyForWebPathname(pathname: string): string | null {
  if (pathname === '/' || pathname === '') {
    return 'home'
  }
  if (pathname === '/terminal-settings') {
    return 'terminal-settings'
  }
  if (pathname === '/troubleshoot') {
    return 'troubleshoot'
  }
  if (/^\/h\/[^/]+\/session\//.test(pathname)) {
    return 'session'
  }
  if (/^\/h\/[^/]+\/?$/.test(pathname)) {
    return 'host'
  }
  return null
}

const pendingRouteReturnFocus = new Map<string, string>()
const activeRestoreKeys = new Set<string>()
let activeRestoreCount = 0

const ENTRY_FOCUS_SELECTOR =
  '[data-testid="pair-code-input"], [data-testid*="back"], [aria-label="Back"], a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [role="button"]:not([aria-disabled="true"]), [role="tab"]:not([aria-disabled="true"]), [tabindex]:not([tabindex="-1"])'

export function rememberWebRouteReturnFocus(routeKey: string, selector: string): void {
  if (Platform.OS !== 'web') {
    return
  }
  pendingRouteReturnFocus.set(routeKey, selector)
}

function findVisibleFocusCandidate(selector: string): HTMLElement | null {
  if (document.querySelector('[role="dialog"][aria-modal="true"], [role="menu"]')) {
    return null
  }
  const isFocusable = (el: HTMLElement) =>
    el.isConnected &&
    el.getClientRects().length > 0 &&
    el.getAttribute('aria-hidden') !== 'true' &&
    el.getAttribute('aria-disabled') !== 'true' &&
    !(el as HTMLButtonElement).disabled &&
    !el.closest('[aria-hidden="true"], [inert]')
  // Evaluate comma-separated selectors in priority order rather than DOM order.
  for (const part of selector
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)) {
    const match = Array.from(document.querySelectorAll<HTMLElement>(part)).find(isFocusable)
    if (match) {
      return match
    }
  }
  return null
}

function scheduleSelectorFocus(selector: string, routeKey?: string): () => void {
  if (routeKey) {
    activeRestoreKeys.add(routeKey)
  }
  activeRestoreCount += 1
  let disposed = false
  let settleScheduled = false
  let observer: MutationObserver | null = null
  const timers: ReturnType<typeof setTimeout>[] = []
  const frames: number[] = []

  const clearPendingKey = () => {
    if (routeKey && pendingRouteReturnFocus.get(routeKey) === selector) {
      pendingRouteReturnFocus.delete(routeKey)
    }
  }

  const cleanup = (consumePending = false) => {
    if (disposed) {
      return
    }
    disposed = true
    if (consumePending) {
      clearPendingKey()
    }
    if (routeKey) {
      activeRestoreKeys.delete(routeKey)
    }
    activeRestoreCount = Math.max(0, activeRestoreCount - 1)
    observer?.disconnect()
    observer = null
    for (const frame of frames) {
      cancelAnimationFrame(frame)
    }
    for (const timer of timers) {
      clearTimeout(timer)
    }
    window.removeEventListener('pointerdown', onUserInput, true)
    window.removeEventListener('keydown', onUserInput, true)
  }

  const onUserInput = () => {
    cleanup(true)
  }

  const attempt = (): boolean => {
    if (disposed) {
      return true
    }
    const candidate = findVisibleFocusCandidate(selector)
    if (!candidate) {
      return false
    }
    if (document.activeElement !== candidate) {
      candidate.focus()
    }
    return document.activeElement === candidate
  }

  const settleCheck = () => {
    if (disposed) {
      return
    }
    if (attempt() && !settleScheduled) {
      settleScheduled = true
      // Re-verify once after any exiting ModalFocusTrap unmount callback settles.
      timers.push(
        setTimeout(() => {
          if (!disposed && attempt()) {
            cleanup(true)
          } else {
            settleScheduled = false
          }
        }, 140)
      )
    }
  }

  // Attempt synchronously on commit so route returns (e.g. narrow Files/Source control -> Session) transfer focus without a single frame on BODY.
  settleCheck()

  frames.push(
    requestAnimationFrame(() => {
      if (disposed) {
        return
      }
      window.addEventListener('pointerdown', onUserInput, true)
      window.addEventListener('keydown', onUserInput, true)
      settleCheck()
      frames.push(
        requestAnimationFrame(() => {
          settleCheck()
        })
      )
    })
  )

  if (typeof MutationObserver !== 'undefined' && document.body) {
    observer = new MutationObserver(() => {
      settleCheck()
    })
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-hidden', 'inert']
    })
  }

  timers.push(setTimeout(() => cleanup(true), 2500))
  return () => cleanup(false)
}

// Consumes a pending return-focus request once focused (for persistent sidebar hosts where useFocusEffect does not refire).
export function restoreWebRouteFocusNow(routeKey: string): (() => void) | undefined {
  if (Platform.OS !== 'web' || typeof document === 'undefined') {
    return undefined
  }
  if (activeRestoreKeys.has(routeKey)) {
    return undefined
  }
  const selector = pendingRouteReturnFocus.get(routeKey)
  if (!selector) {
    return undefined
  }
  return scheduleSelectorFocus(selector, routeKey)
}

// Restores keyboard focus to the opener when returning to a web Stack route, handling async remounts and exiting modals.
export function useRestoreWebRouteFocus(routeKey: string): void {
  useFocusEffect(
    useCallback(() => restoreWebRouteFocusNow(routeKey), [routeKey])
  )
}

// Ensures forward navigation between root web routes never leaves keyboard focus stranded on document.body.
export function useWebRouteEntryFocus(pathname: string): void {
  const prevPathRef = useRef<string | null>(null)
  useIsomorphicLayoutEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      return
    }
    const prev = prevPathRef.current
    prevPathRef.current = pathname
    if (!prev || prev === pathname) {
      return
    }
    const pendingKey = routeKeyForWebPathname(pathname)
    if (pendingKey && pendingRouteReturnFocus.has(pendingKey)) {
      return restoreWebRouteFocusNow(pendingKey)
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
    const tryFocusIfStranded = (): boolean => {
      if (disposed) {
        return true
      }
      // Yield to any active return-focus restoration or open modal/menu.
      if (
        activeRestoreCount > 0 ||
        document.querySelector('[role="dialog"][aria-modal="true"], [role="menu"]')
      ) {
        return false
      }
      const active = document.activeElement
      if (
        active instanceof HTMLElement &&
        active !== document.body &&
        active !== document.documentElement &&
        active.isConnected &&
        active.getClientRects().length > 0 &&
        !active.closest('[aria-hidden="true"], [inert]')
      ) {
        cleanup()
        return true
      }
      const candidate = findVisibleFocusCandidate(ENTRY_FOCUS_SELECTOR)
      if (!candidate) {
        return false
      }
      candidate.focus()
      if (document.activeElement === candidate) {
        return true
      }
      return false
    }
    // Attempt synchronously before first paint so forward route transitions have 0 frames on BODY.
    // Keep observing briefly during route hydration (e.g. Home -> Host header swap) until user input or settle timeout.
    tryFocusIfStranded()
    window.addEventListener('pointerdown', cleanup, true)
    window.addEventListener('keydown', cleanup, true)
    if (typeof MutationObserver !== 'undefined' && document.body) {
      observer = new MutationObserver(() => {
        tryFocusIfStranded()
      })
      observer.observe(document.body, { childList: true, subtree: true })
    }
    frames.push(
      requestAnimationFrame(() => {
        tryFocusIfStranded()
      })
    )
    timers.push(setTimeout(cleanup, 650))
    return cleanup
  }, [pathname])
}
