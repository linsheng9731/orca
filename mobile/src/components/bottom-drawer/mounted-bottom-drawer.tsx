import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import {
  View,
  Pressable,
  useWindowDimensions,
  ScrollView,
  Keyboard,
  Platform,
  type ScrollViewInstance
} from 'react-native'
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler'
import Animated, { useSharedValue, useAnimatedStyle, withTiming } from 'react-native-reanimated'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { spacing } from '../../theme/mobile-theme'
import { resolveBottomDrawerFillHeight } from './bottom-drawer-fill-height'
import { resolveBottomDrawerKeyboardInset } from './bottom-drawer-keyboard-inset'
import { AutoHeight } from '../motion/AutoHeight'
import {
  bottomDrawerOffset,
  bottomDrawerScrim,
  bottomDrawerTravel
} from './bottom-drawer-drag-motion'
import { bottomDrawerStylesSheet } from './bottom-drawer-styles'
import {
  useBottomDrawerModalHost,
  useBottomDrawerModalHostBackClaim
} from './bottom-drawer-modal-host-scope'
import { BottomDrawerPortal } from './bottom-drawer-portal'
import { useResponsiveLayout } from '../../layout/responsive-layout'
import { useWindowSafeAreaInsets } from '../../layout/side-safe-area'
import { useBackClaim } from '../../navigation/use-back-claim'
import {
  currentSoftKeyboardHeight,
  subscribeSoftKeyboard
} from '../../platform/keyboard/keyboard-occlusion'
import { hostOs } from '../../platform/host-os'
import { hideDrawer, showDrawer, useBottomDrawerDrag } from './use-bottom-drawer-drag'
import { useReduceMotion } from '../../platform/accessibility/use-reduced-motion'
import { useThemedStyles } from '../../theme/themed-styles'

const useIsomorphicLayoutEffect = Platform.OS === 'web' ? useLayoutEffect : useEffect

const DRAWER_FALLBACK_FOCUS_SELECTOR =
  'button:not([disabled]), [role="button"]:not([aria-disabled="true"]), a[href], input:not([disabled]), [role="tab"]:not([aria-disabled="true"])'

const SHEET_FOCUSABLE_SELECTOR =
  'a[href]:not([tabindex="-1"]), button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([tabindex="-1"]), textarea:not([disabled]):not([tabindex="-1"]), select:not([disabled]):not([tabindex="-1"]), [role="button"]:not([aria-disabled="true"]):not([tabindex="-1"]), [role="radio"]:not([aria-disabled="true"]):not([tabindex="-1"]), [role="checkbox"]:not([aria-disabled="true"]):not([tabindex="-1"]), [role="switch"]:not([aria-disabled="true"]):not([tabindex="-1"]), [role="menuitem"]:not([aria-disabled="true"]):not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])'

function getSheetFocusables(sheet: HTMLElement): HTMLElement[] {
  return Array.from(sheet.querySelectorAll<HTMLElement>(SHEET_FOCUSABLE_SELECTOR)).filter(
    (el) =>
      el.isConnected &&
      el.getClientRects().length > 0 &&
      el.getAttribute('aria-hidden') !== 'true' &&
      !el.closest('[aria-hidden="true"], [inert]')
  )
}

function isFocusRestorable(el: HTMLElement | null): el is HTMLElement {
  return (
    !!el &&
    el.isConnected &&
    el !== document.body &&
    el !== document.documentElement &&
    el.getClientRects().length > 0 &&
    el.getAttribute('aria-hidden') !== 'true' &&
    el.getAttribute('aria-disabled') !== 'true' &&
    !(el as HTMLButtonElement).disabled &&
    !el.closest('[aria-hidden="true"], [inert]')
  )
}

function focusDrawerFallback(): void {
  const sessionTabsToggle = document.querySelector<HTMLElement>(
    '[data-testid="session-tabs-toggle-button"], [aria-controls="orca-session-tab-sidebar"]'
  )
  if (isFocusRestorable(sessionTabsToggle)) {
    sessionTabsToggle.focus()
    return
  }
  const fallback = Array.from(
    document.querySelectorAll<HTMLElement>(DRAWER_FALLBACK_FOCUS_SELECTOR)
  ).find(isFocusRestorable)
  fallback?.focus()
}

function scheduleDrawerCloseFocusRestore(toRestore: HTMLElement | null): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') {
    return
  }
  let cancelled = false
  let settleTimer: ReturnType<typeof setTimeout> | null = null
  const stop = () => {
    cancelled = true
    if (settleTimer !== null) {
      clearTimeout(settleTimer)
      settleTimer = null
    }
    window.removeEventListener('pointerdown', stop, true)
    window.removeEventListener('keydown', stop, true)
  }
  window.addEventListener('pointerdown', stop, true)
  window.addEventListener('keydown', stop, true)
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (cancelled) {
        return
      }
      if (document.querySelector('[role="dialog"][aria-modal="true"], [role="menu"]')) {
        stop()
        return
      }
      if (isFocusRestorable(toRestore)) {
        toRestore.focus()
        // Re-verify after any concurrent exit animation (e.g. an overlay sidebar closing) unmounts toRestore.
        settleTimer = setTimeout(() => {
          settleTimer = null
          const keepRunning = !cancelled
          stop()
          if (!keepRunning) {
            return
          }
          if (document.querySelector('[role="dialog"][aria-modal="true"], [role="menu"]')) {
            return
          }
          const active = document.activeElement
          const focusStranded =
            !active ||
            active === document.body ||
            active === document.documentElement ||
            !active.isConnected
          if (focusStranded || !isFocusRestorable(toRestore)) {
            focusDrawerFallback()
          }
        }, 280)
        return
      }
      stop()
      const active = document.activeElement
      const focusStranded =
        !active ||
        active === document.body ||
        active === document.documentElement ||
        !active.isConnected
      if (!focusStranded) {
        return
      }
      focusDrawerFallback()
    })
  })
}

// The grabber row above the content: its padding plus the 5 pt bar.
const HANDLE_AREA_HEIGHT = spacing.sm + 5 + spacing.md

export type MountedBottomDrawerProps = {
  visible: boolean
  onClose: () => void
  onHidden: () => void
  children: ReactNode
  dragContentToDismiss?: boolean
  contentScrollable?: boolean
  fillAvailable?: boolean
  // Pinned-under sheet preserves size but must not receive touches, backdrop or keyboard lift.
  interactive?: boolean
  /** False holds the sheet up while it works: Back, the backdrop and drags leave it in place. */
  dismissible?: boolean
  zIndex?: number
  /** When this changes to a non-null value the content scrolls back to its top, e.g. a new page. */
  scrollResetKey?: string | null
  /** False leaves the screen behind undimmed, for a sheet whose changes show there. */
  dimsBackground?: boolean
}

export function MountedBottomDrawer({
  visible,
  onClose,
  onHidden,
  children,
  dragContentToDismiss = true,
  contentScrollable = true,
  fillAvailable = false,
  interactive = true,
  dismissible = true,
  zIndex = 1000,
  scrollResetKey = null,
  dimsBackground = true
}: MountedBottomDrawerProps) {
  const styles = useThemedStyles(bottomDrawerStylesSheet)
  const t = useMobileTranslation()
  const progress = useSharedValue(0)
  const fade = useSharedValue(0)
  const reducedMotion = useReduceMotion()
  const motion = useMemo(() => ({ progress, fade, reducedMotion }), [progress, fade, reducedMotion])
  const keyboardOffset = useSharedValue(0)
  const scrollOffsetY = useSharedValue(0)
  const scrollRef = useRef<ScrollViewInstance>(null)
  useEffect(() => {
    if (scrollResetKey !== null) {
      scrollRef.current?.scrollTo({ y: 0, animated: false })
      scrollOffsetY.value = 0
    }
  }, [scrollOffsetY, scrollResetKey])
  // Use React layout inset for fill height shrink plus lift; translation alone can cross status-bar gap.
  const [keyboardInset, setKeyboardInset] = useState(0)
  const { height: screenHeight } = useWindowDimensions()
  const sheetHeight = useSharedValue(screenHeight)
  const insets = useWindowSafeAreaInsets()
  // Cap/center tablet width while retaining phone's bottom anchor; on wide desktop web render a centered dialog.
  const { isWideLayout, modalMaxWidth } = useResponsiveLayout()
  const isDesktopDialog = Platform.OS === 'web' && isWideLayout
  // Anchor desktop dialogs at a consistent optical top inset so nested pickers never jump vertically.
  const desktopTopInset = Math.max(32, Math.min(72, Math.round(screenHeight * 0.08)))
  const insideModalHost = useBottomDrawerModalHost() !== null
  // Capture opener synchronously on initial render before React commits child <TextInput autoFocus>.
  const previousFocusRef = useRef<HTMLElement | null>(
    Platform.OS === 'web' && typeof document !== 'undefined'
      ? (() => {
          const active = document.activeElement
          return active instanceof HTMLElement &&
            active !== document.body &&
            active !== document.documentElement
            ? active
            : null
        })()
      : null
  )
  const savedFocusWhileCoveredRef = useRef<HTMLElement | null>(null)
  const didInitialFocusRef = useRef(false)
  const overlayDomRef = useRef<HTMLElement | null>(null)
  const anchorDomRef = useRef<HTMLElement | null>(null)
  const backdropDomRef = useRef<HTMLElement | null>(null)
  // Restore opener focus after unmount (once RNW <Modal> and ModalFocusTrap are completely removed).
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      return undefined
    }
    return () => {
      const toRestore = previousFocusRef.current
      previousFocusRef.current = null
      scheduleDrawerCloseFocusRestore(toRestore)
    }
  }, [])
  const fillHeight = fillAvailable
    ? isDesktopDialog
      ? Math.min(Math.max(320, screenHeight - desktopTopInset - 32), 680)
      : resolveBottomDrawerFillHeight({
          screenHeight,
          topInset: insets.top,
          keyboardInset,
          topGap: spacing.lg
        })
    : undefined

  useIsomorphicLayoutEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      return
    }
    if (visible && interactive) {
      if (!previousFocusRef.current) {
        const active = document.activeElement
        previousFocusRef.current =
          active instanceof HTMLElement &&
          active !== document.body &&
          active !== document.documentElement
            ? active
            : null
      }
      const observers: MutationObserver[] = []
      const timers: ReturnType<typeof setTimeout>[] = []
      const savedOutside: Array<{
        el: HTMLElement
        inert: boolean
        ariaHidden: string | null
      }> = []
      const applyOutsideInert = () => {
        if (savedOutside.length > 0) {
          return
        }
        const backdropEl = backdropDomRef.current
        let cursor: HTMLElement | null = anchorDomRef.current
        while (cursor && cursor !== document.body) {
          const parent: HTMLElement | null = cursor.parentElement
          if (parent) {
            for (const sibling of Array.from(parent.children)) {
              if (
                sibling !== cursor &&
                sibling instanceof HTMLElement &&
                sibling.tagName !== 'SCRIPT' &&
                sibling.tagName !== 'STYLE' &&
                sibling.tagName !== 'LINK' &&
                (!backdropEl || (sibling !== backdropEl && !sibling.contains(backdropEl)))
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
      }
      const getSheet = () =>
        anchorDomRef.current?.querySelector<HTMLElement>('[data-testid="bottom-drawer-sheet"]') ??
        null
      const getFocusables = (sheet: HTMLElement): HTMLElement[] => getSheetFocusables(sheet)
      const onFocusIn = (event: FocusEvent) => {
        const sheet = getSheet()
        const target = event.target
        if (sheet && target instanceof HTMLElement && sheet.contains(target) && target !== sheet) {
          savedFocusWhileCoveredRef.current = target
        }
      }
      document.addEventListener('focusin', onFocusIn, true)
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key !== 'Tab') {
          return
        }
        const sheet = getSheet()
        if (!sheet) {
          return
        }
        const focusables = getFocusables(sheet)
        if (focusables.length === 0) {
          event.preventDefault()
          sheet.focus()
          return
        }
        const active = document.activeElement as HTMLElement | null
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        if (event.shiftKey) {
          if (!active || !sheet.contains(active) || active === first || active === sheet) {
            event.preventDefault()
            last?.focus()
          }
        } else if (!active || !sheet.contains(active) || active === last) {
          event.preventDefault()
          first?.focus()
        }
      }
      document.addEventListener('keydown', onKeyDown, true)
      // Un-inert synchronously when becoming interactive again so a closing child drawer can restore focus into this sheet.
      const immediateOverlay = overlayDomRef.current
      if (immediateOverlay) {
        immediateOverlay.removeAttribute('aria-hidden')
        ;(immediateOverlay as HTMLElement & { inert?: boolean }).inert = false
      }
      const immediateSheet = getSheet()
      if (immediateSheet) {
        immediateSheet.removeAttribute('aria-hidden')
        ;(immediateSheet as HTMLElement & { inert?: boolean }).inert = false
        immediateSheet.setAttribute('role', 'dialog')
        immediateSheet.setAttribute('aria-modal', 'true')
        immediateSheet.setAttribute('tabindex', '-1')
      }
      const preventBackdropFocus = (event: Event) => {
        event.preventDefault()
      }
      const immediateBackdrop = backdropDomRef.current
      if (immediateBackdrop) {
        immediateBackdrop.removeAttribute('tabindex')
        immediateBackdrop.setAttribute('aria-hidden', 'true')
        immediateBackdrop.addEventListener('mousedown', preventBackdropFocus)
        immediateBackdrop.addEventListener('pointerdown', preventBackdropFocus)
      }
      const isInitialOpen = !didInitialFocusRef.current
      didInitialFocusRef.current = true
      if (isInitialOpen && immediateSheet) {
        const currentActive = document.activeElement
        const alreadyFocusedInside =
          currentActive instanceof HTMLElement &&
          immediateSheet.contains(currentActive) &&
          currentActive !== immediateSheet
        if (!alreadyFocusedInside) {
          // Move focus into the dialog synchronously BEFORE marking outside siblings inert so no frame observes BODY or hidden focus.
          const firstFocusable = getFocusables(immediateSheet)[0]
          if (firstFocusable) {
            firstFocusable.focus()
          } else {
            immediateSheet.focus()
          }
        }
      }
      applyOutsideInert()
      let restoreCancelled = false
      const cancelRestore = () => {
        restoreCancelled = true
      }
      window.addEventListener('pointerdown', cancelRestore, true)
      window.addEventListener('keydown', cancelRestore, true)
      const focusFirstInSheet = () => {
        if (restoreCancelled) {
          return false
        }
        const sheet = getSheet()
        if (!sheet) {
          return false
        }
        const currentActive = document.activeElement
        const alreadyFocusedInside =
          currentActive instanceof HTMLElement &&
          sheet.contains(currentActive) &&
          currentActive !== sheet &&
          currentActive.getClientRects().length > 0
        if (alreadyFocusedInside) {
          return true
        }
        const firstFocusable = getFocusables(sheet)[0]
        if (firstFocusable) {
          firstFocusable.focus()
          return document.activeElement === firstFocusable
        }
        sheet.focus()
        return false
      }
      const restoreSheetFocus = () => {
        if (restoreCancelled) {
          return
        }
        const sheet = getSheet()
        if (!sheet) {
          return
        }
        const openModals = Array.from(
          document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"], [role="menu"]')
        ).filter((el) => el !== sheet && el.getClientRects().length > 0)
        if (openModals.length > 0) {
          return
        }
        const active = document.activeElement
        if (active instanceof HTMLElement && sheet.contains(active) && active !== sheet) {
          return
        }
        const saved = savedFocusWhileCoveredRef.current
        const target =
          saved &&
          saved.isConnected &&
          sheet.contains(saved) &&
          saved.getClientRects().length > 0 &&
          !saved.closest('[aria-hidden="true"], [inert]')
            ? saved
            : (getFocusables(sheet)[0] ?? sheet)
        target.focus()
      }
      if (!isInitialOpen) {
        restoreSheetFocus()
      }
      const frame = requestAnimationFrame(() => {
        applyOutsideInert()
        const backdrop = backdropDomRef.current
        if (backdrop) {
          backdrop.removeAttribute('tabindex')
          backdrop.setAttribute('aria-hidden', 'true')
        }
        const sheet = getSheet()
        if (!sheet) {
          return
        }
        sheet.removeAttribute('aria-hidden')
        ;(sheet as HTMLElement & { inert?: boolean }).inert = false
        sheet.setAttribute('role', 'dialog')
        sheet.setAttribute('aria-modal', 'true')
        sheet.setAttribute('tabindex', '-1')
        // Neutralize RNW <Modal>'s unnamed outer [role="dialog"] and guard against re-renders re-applying it.
        const neutralizeOuterDialog = (el: HTMLElement) => {
          if (el.getAttribute('role') === 'dialog') {
            el.setAttribute('role', 'presentation')
          }
          if (el.hasAttribute('aria-modal')) {
            el.removeAttribute('aria-modal')
          }
        }
        let parent = sheet.parentElement
        while (parent) {
          if (parent.getAttribute('role') === 'dialog' || parent.hasAttribute('aria-modal')) {
            const target = parent
            neutralizeOuterDialog(target)
            if (typeof MutationObserver !== 'undefined') {
              const observer = new MutationObserver(() => {
                neutralizeOuterDialog(target)
              })
              observer.observe(target, { attributes: true, attributeFilter: ['role', 'aria-modal'] })
              observers.push(observer)
            }
          }
          parent = parent.parentElement
        }
        const syncDialogLabel = () => {
          const heading = sheet.querySelector<HTMLElement>('[role="heading"], h1, h2, h3')
          if (heading) {
            if (!heading.id) {
              heading.id = `orca-dialog-title-${Date.now()}`
            }
            sheet.setAttribute('aria-labelledby', heading.id)
            sheet.removeAttribute('aria-label')
          } else {
            sheet.setAttribute('aria-label', t('components.mountedBottomDrawer.dialog', 'Dialog'))
          }
        }
        syncDialogLabel()
        // When an open BottomDrawer swaps its inner sub-sheet (e.g. Workspace menu -> Status picker), the trigger unmounts and focus drops to BODY; recover focus into the new sub-sheet.
        if (typeof MutationObserver !== 'undefined') {
          const swapObserver = new MutationObserver(() => {
            if (!sheet.isConnected || sheet.getAttribute('aria-hidden') === 'true') {
              return
            }
            syncDialogLabel()
            const active = document.activeElement
            const focusStranded =
              !active ||
              active === document.body ||
              active === document.documentElement ||
              !active.isConnected ||
              active.getClientRects().length === 0
            if (!focusStranded) {
              return
            }
            // Only reclaim focus if no newer modal dialog sits above this drawer.
            const openDialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]')
            if (openDialogs.length > 0 && openDialogs[openDialogs.length - 1] !== sheet) {
              return
            }
            const checkedRadio = sheet.querySelector<HTMLElement>(
              '[role="radio"][aria-checked="true"]:not([aria-disabled="true"])'
            )
            const target =
              checkedRadio && checkedRadio.getClientRects().length > 0
                ? checkedRadio
                : getFocusables(sheet)[0]
            if (target) {
              target.focus()
            }
          })
          swapObserver.observe(sheet, { childList: true, subtree: true })
          observers.push(swapObserver)
        }
        if (isInitialOpen) {
          // Focus first focusable child (e.g. radio option); retry briefly if layout/portal settled after the first frame.
          if (!focusFirstInSheet()) {
            const retry = () => {
              focusFirstInSheet()
            }
            const nextFrame = requestAnimationFrame(retry)
            timers.push(setTimeout(retry, 80))
            timers.push(setTimeout(() => cancelAnimationFrame(nextFrame), 200))
            if (typeof MutationObserver !== 'undefined') {
              const readyObserver = new MutationObserver(() => {
                if (focusFirstInSheet()) {
                  readyObserver.disconnect()
                }
              })
              readyObserver.observe(sheet, { childList: true, subtree: true, attributes: true })
              observers.push(readyObserver)
              timers.push(setTimeout(() => readyObserver.disconnect(), 400))
            }
          }
        } else {
          // Reclaim focus after an exiting child ModalFocusTrap unmounts (its animation finishes ~180–260ms later).
          restoreSheetFocus()
          timers.push(setTimeout(restoreSheetFocus, 180))
          timers.push(setTimeout(restoreSheetFocus, 340))
          if (typeof MutationObserver !== 'undefined' && document.body) {
            const childExitObserver = new MutationObserver(() => {
              restoreSheetFocus()
            })
            childExitObserver.observe(document.body, { childList: true, subtree: true })
            observers.push(childExitObserver)
            timers.push(setTimeout(() => childExitObserver.disconnect(), 600))
          }
        }
      })
      return () => {
        restoreCancelled = true
        cancelAnimationFrame(frame)
        for (const timer of timers) {
          clearTimeout(timer)
        }
        document.removeEventListener('focusin', onFocusIn, true)
        document.removeEventListener('keydown', onKeyDown, true)
        immediateBackdrop?.removeEventListener('mousedown', preventBackdropFocus)
        immediateBackdrop?.removeEventListener('pointerdown', preventBackdropFocus)
        window.removeEventListener('pointerdown', cancelRestore, true)
        window.removeEventListener('keydown', cancelRestore, true)
        for (const observer of observers) {
          observer.disconnect()
        }
        for (let i = savedOutside.length - 1; i >= 0; i -= 1) {
          const saved = savedOutside[i]
          if (!saved) {
            continue
          }
          saved.el.inert = saved.inert
          if (saved.ariaHidden === null) {
            saved.el.removeAttribute('aria-hidden')
          } else {
            saved.el.setAttribute('aria-hidden', saved.ariaHidden)
          }
        }
      }
    }
    if (visible && !interactive) {
      const sheet =
        anchorDomRef.current?.querySelector<HTMLElement>('[data-testid="bottom-drawer-sheet"]') ??
        null
      if (sheet) {
        const active = document.activeElement
        if (active instanceof HTMLElement && sheet.contains(active) && active !== sheet) {
          savedFocusWhileCoveredRef.current = active
        }
        sheet.setAttribute('aria-hidden', 'true')
        sheet.removeAttribute('aria-modal')
        ;(sheet as HTMLElement & { inert?: boolean }).inert = true
      }
      return undefined
    }
    if (!visible) {
      didInitialFocusRef.current = false
      savedFocusWhileCoveredRef.current = null
      const exitingOverlay = overlayDomRef.current
      if (exitingOverlay) {
        exitingOverlay.removeAttribute('aria-modal')
        exitingOverlay.setAttribute('aria-hidden', 'true')
        ;(exitingOverlay as HTMLElement & { inert?: boolean }).inert = true
      }
      const exitingSheet =
        anchorDomRef.current?.querySelector<HTMLElement>('[data-testid="bottom-drawer-sheet"]') ??
        null
      if (exitingSheet) {
        exitingSheet.removeAttribute('role')
        exitingSheet.removeAttribute('aria-modal')
        exitingSheet.setAttribute('aria-hidden', 'true')
        ;(exitingSheet as HTMLElement & { inert?: boolean }).inert = true
      }
      const toRestore = previousFocusRef.current
      previousFocusRef.current = null
      // Move focus out of the exiting overlay synchronously so neither the exit animation nor unmount can leave focus on BODY or backdrop.
      const remainingDialog =
        Array.from(
          document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')
        ).find(
          (el) =>
            el !== exitingSheet &&
            el.getClientRects().length > 0 &&
            !el.closest('[aria-hidden="true"], [inert]')
        ) ?? null
      if (remainingDialog) {
        const active = document.activeElement
        const alreadyInsideRemaining =
          active instanceof HTMLElement &&
          remainingDialog.contains(active) &&
          active !== remainingDialog &&
          !active.closest('[aria-hidden="true"], [inert]')
        if (!alreadyInsideRemaining) {
          const target =
            isFocusRestorable(toRestore) && remainingDialog.contains(toRestore)
              ? toRestore
              : (getSheetFocusables(remainingDialog)[0] ?? remainingDialog)
          target.focus()
        }
      } else if (!document.querySelector('[role="menu"]')) {
        if (isFocusRestorable(toRestore)) {
          toRestore.focus()
        } else {
          const active = document.activeElement
          const focusInsideExiting =
            active instanceof HTMLElement &&
            ((!!exitingOverlay && exitingOverlay.contains(active)) ||
              (!!exitingSheet && exitingSheet.contains(active)))
          const focusUnrestorable = !isFocusRestorable(active instanceof HTMLElement ? active : null)
          if (focusInsideExiting || focusUnrestorable) {
            focusDrawerFallback()
          }
        }
      }
      scheduleDrawerCloseFocusRestore(toRestore)
    }
    return undefined
  }, [interactive, t, visible])

  // Remount on picker handback to heal stale native view binding; unchanged/nudged shared-value writes cannot repaint (device-verified).
  // Pinned sheet holds target progress while covered; seed fresh view from authoritative shared values because swap 166ms precedes enter animation 180ms.
  const [windowEpoch, setWindowEpoch] = useState(0)
  const wasInteractiveRef = useRef(interactive)
  useEffect(() => {
    const tookWindowBack = visible && interactive && !wasInteractiveRef.current
    wasInteractiveRef.current = interactive
    if (!tookWindowBack) {
      return
    }
    showDrawer(motion)
    // Pages have no native binding to heal, and a remount there paints one empty frame of the sheet.
    if (Platform.OS !== 'web') {
      setWindowEpoch((epoch) => epoch + 1)
    }
  }, [interactive, visible])

  useEffect(() => {
    // Both directions run from wherever the sheet is, so a reopen mid-close never jumps.
    if (visible) {
      scrollOffsetY.value = 0
      showDrawer(motion)
    } else {
      Keyboard.dismiss()
      setKeyboardInset(0)
      hideDrawer(motion, onHidden)
    }
  }, [onHidden, visible])

  // Use keyboard seam events: iOS Modal ignores KAV and Android useAnimatedKeyboard needs adjustNothing; page seam uses shell measurements.
  useEffect(() => {
    // Only top interactive sheet owns keyboard inset/lift; pinned-under sheet stays laid out without moving.
    if (!visible || !interactive) {
      keyboardOffset.value = 0
      setKeyboardInset(0)
      return
    }

    function applyKeyboardHeight(keyboardHeight: number, duration = 0): void {
      const inset = resolveBottomDrawerKeyboardInset({
        keyboardHeight,
        bottomInset: insets.bottom,
        fillAvailable,
        platform: hostOs()
      })
      setKeyboardInset(inset)
      if (duration > 0) {
        keyboardOffset.value = withTiming(inset, { duration })
      } else {
        keyboardOffset.value = inset
      }
    }

    // Seed fill sheets (autoFocus may precede listeners) and page sheets (focus moving under an open IME sends no event); native content sheets own a Modal window, where stale metrics would stick.
    if (fillAvailable || Platform.OS === 'web') {
      const existing = currentSoftKeyboardHeight()
      if (existing > 0) {
        applyKeyboardHeight(existing)
      }
    }

    const unsubscribe = subscribeSoftKeyboard(
      (height, duration) => {
        applyKeyboardHeight(height, duration || 250)
      },
      (duration) => {
        setKeyboardInset(0)
        keyboardOffset.value = withTiming(0, { duration: duration || 250 })
      }
    )

    return () => {
      unsubscribe()
      keyboardOffset.value = 0
      setKeyboardInset(0)
    }
  }, [visible, interactive, insets.bottom, fillAvailable])

  const dismiss = useCallback(() => {
    // Never restart hide mid-close: cancellation prevents onHidden and leaves invisible Modal swallowing taps (Android Back).
    if (!visible || !dismissible) {
      return
    }
    Keyboard.dismiss()
    if (Platform.OS === 'web') {
      // Flip visible immediately on web so modal semantics/inert clear and focus restores on frame 0 while the visible-false effect runs the exit animation.
      onClose()
      return
    }
    hideDrawer(motion, onClose)
  }, [dismissible, onClose, motion, visible])

  // Top interactive sheet claims native/shell Back so Android closes drawer rather than screen; pinned-under sheet never owns key.
  useBackClaim(
    visible && interactive
      ? () => {
          dismiss()
          return true
        }
      : null
  )
  useBottomDrawerModalHostBackClaim(visible && interactive ? dismiss : null)

  const { scrollHandler, scrollGesture, handlePanGesture, contentPanGesture } = useBottomDrawerDrag(
    { ...motion, sheetHeight, screenHeight, scrollOffsetY, onDismiss: onClose, dismissible }
  )

  const drawerStyle = useAnimatedStyle(() => {
    // Fill layout already shrinks/lifts via inset and marginBottom; subtracting keyboardOffset again hides dock under keys.
    const keyboardShift = fillAvailable ? 0 : keyboardOffset.value
    const travel = isDesktopDialog ? 16 : bottomDrawerTravel(sheetHeight.value, screenHeight)
    return {
      opacity: fade.value,
      transform: [{ translateY: bottomDrawerOffset(progress.value, travel) - keyboardShift }]
    }
  }, [progress, fade, keyboardOffset, screenHeight, fillAvailable, sheetHeight, isDesktopDialog])

  const backdropStyle = useAnimatedStyle(() => {
    const travel = bottomDrawerTravel(sheetHeight.value, screenHeight)
    return { opacity: fade.value * bottomDrawerScrim(progress.value, travel, sheetHeight.value) }
  }, [progress, fade, sheetHeight, screenHeight])

  // Use full-screen native Modal (own/shared) to escape nested ScrollView clipping; progress drives animationType:none so exit finishes before unmount.
  const handle = (
    <GestureDetector gesture={handlePanGesture}>
      {/* Drag only: the backdrop is the one "Dismiss drawer" button a screen reader meets. */}
      <Animated.View
        style={styles.handleHitArea}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
      >
        <View style={styles.handle} />
      </Animated.View>
    </GestureDetector>
  )

  const content = !contentScrollable ? (
    <View style={[styles.staticContent, fillAvailable && styles.staticContentFill]}>
      {children}
    </View>
  ) : dragContentToDismiss && !isDesktopDialog ? (
    <GestureDetector gesture={contentPanGesture}>
      <Animated.View collapsable={false} style={styles.scrollFrame}>
        <GestureDetector gesture={scrollGesture}>
          <Animated.ScrollView
            ref={scrollRef}
            bounces={false}
            keyboardShouldPersistTaps="handled"
            onScroll={scrollHandler}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={Platform.OS === 'web'}
          >
            {children}
          </Animated.ScrollView>
        </GestureDetector>
      </Animated.View>
    </GestureDetector>
  ) : (
    <ScrollView
      ref={scrollRef}
      bounces={false}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={Platform.OS === 'web'}
    >
      {children}
    </ScrollView>
  )

  // A content-sized sheet rides the keyboard by translation, so its cap gives that lift back; fill sheets shrink via fillHeight.
  const sheetMaxHeight = isDesktopDialog
    ? Math.max(240, Math.min(screenHeight - desktopTopInset - 32, 720))
    : Math.max(0, screenHeight - insets.top - spacing.lg - (fillAvailable ? 0 : keyboardInset))
  // Content-sized sheets ease to a new height when what they show changes; fill sheets have a fixed one.
  const contentCap = Math.max(
    0,
    sheetMaxHeight -
      (insets.bottom + spacing.lg) -
      (isDesktopDialog ? spacing.md : HANDLE_AREA_HEIGHT)
  )
  const body = (
    <>
      {isDesktopDialog ? null : handle}
      {fillAvailable ? content : <AutoHeight maxHeight={contentCap}>{content}</AutoHeight>}
    </>
  )

  const overlay = (
    <Animated.View
      ref={
        Platform.OS === 'web'
          ? (node: unknown) => {
              overlayDomRef.current = node as HTMLElement | null
            }
          : undefined
      }
      pointerEvents={visible && interactive ? 'auto' : 'none'}
      style={[styles.overlay, { zIndex, elevation: zIndex }]}
      accessibilityViewIsModal={visible && interactive}
      aria-modal={Platform.OS === 'web' ? undefined : visible && interactive}
      onAccessibilityEscape={interactive ? dismiss : undefined}
    >
      <GestureHandlerRootView style={styles.root}>
        {/* A pinned-under sheet keeps its dim, so a sheet stacked over it deepens the dim instead of flashing it. */}
        <Animated.View
          style={[styles.backdrop, !dimsBackground && styles.backdropClear, backdropStyle]}
        >
          {/* Sheets carry no close button, so the dimmed backdrop is the screen reader's way out on native; on web keep focus inside the dialog and dismiss via click or Escape. */}
          {interactive ? (
            <Pressable
              ref={
                Platform.OS === 'web'
                  ? (node) => {
                      const el = node as unknown as HTMLElement | null
                      backdropDomRef.current = el
                      if (el) {
                        el.removeAttribute('tabindex')
                        el.setAttribute('aria-hidden', 'true')
                      }
                    }
                  : undefined
              }
              style={styles.backdropPressable}
              onPress={dismiss}
              accessible={Platform.OS !== 'web'}
              accessibilityRole={Platform.OS === 'web' ? undefined : 'button'}
              accessibilityLabel={
                Platform.OS === 'web'
                  ? undefined
                  : t('components.mountedBottomDrawer.dismissDrawer', 'Dismiss drawer')
              }
            />
          ) : null}
        </Animated.View>

        <View
          ref={
            Platform.OS === 'web'
              ? (node) => {
                  anchorDomRef.current = node as unknown as HTMLElement | null
                }
              : undefined
          }
          style={[
            styles.anchor,
            isWideLayout && styles.anchorWide,
            isDesktopDialog && styles.anchorDesktopDialog,
            isDesktopDialog && { paddingTop: desktopTopInset, paddingBottom: spacing.xl },
            { paddingLeft: insets.left, paddingRight: insets.right }
          ]}
          pointerEvents="box-none"
        >
          <Animated.View
            // Why: remount per window hand-back — see the windowEpoch effect.
            key={windowEpoch}
            // The sheet names itself so a check can find it without reading its styling.
            testID="bottom-drawer-sheet"
            style={[
              styles.drawer,
              isDesktopDialog && styles.drawerDesktopDialog,
              fillAvailable ? styles.drawerFill : null,
              {
                width: '100%',
                maxWidth: isWideLayout ? modalMaxWidth : undefined,
                maxHeight: sheetMaxHeight,
                // Fill shrinks height and adds marginBottom to align bottom above keys; content-sized mode retains translateY shift.
                height: fillHeight,
                marginBottom: fillAvailable && !isDesktopDialog ? keyboardInset : 0,
                paddingBottom: isDesktopDialog
                  ? spacing.lg
                  : fillAvailable && keyboardInset > 0
                    ? spacing.sm
                    : insets.bottom + spacing.lg
              },
              drawerStyle
            ]}
            onLayout={(event) => {
              sheetHeight.value = event.nativeEvent.layout.height
            }}
          >
            {body}
            {isDesktopDialog ? null : <View style={styles.bottomExtension} />}
          </Animated.View>
        </View>
      </GestureHandlerRootView>
    </Animated.View>
  )

  // Shared host owns sole Modal/Android Back; nested Modal would restore iOS presentation race.
  if (insideModalHost) {
    return overlay
  }

  return <BottomDrawerPortal onRequestClose={dismiss}>{overlay}</BottomDrawerPortal>
}
