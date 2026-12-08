import type { TerminalDocumentScope } from '../document-scope'
import { notify } from '../host-bridge/host-notify'
import { repositionOverlay, stopEdgeScroll } from './selection-overlay'
import { seedWordSelection } from './selection-range'
import { resetSmoothScrollOffset } from '../viewport/normal-buffer-smooth-scroll'
import { stopSurfaceTouchGestures } from '../surface-input/surface-touch-gesture-stop'

// Keep overlay transitions outside range math to avoid an overlay import cycle.

export function focusLiveTerminalInput(scope: TerminalDocumentScope) {
  if (typeof document === 'undefined') {
    return
  }
  const liveInput = Array.from(
    document.querySelectorAll<HTMLElement>('input[data-orca-live-terminal-input="true"]')
  ).find(
    (el) =>
      el.isConnected &&
      el.getClientRects().length > 0 &&
      !(el as HTMLInputElement).disabled &&
      !el.closest('[aria-hidden="true"], [inert]')
  )
  if (liveInput) {
    liveInput.focus({ preventScroll: true })
  } else {
    scope.root?.querySelector<HTMLElement>('.xterm-helper-textarea')?.focus({ preventScroll: true })
  }
}

export function cancelSelect(scope: TerminalDocumentScope) {
  scope.selMode = 'navigate'
  scope.sel = null
  stopEdgeScroll(scope)
  if (scope.term) {
    try {
      scope.term.clearSelection()
    } catch {}
    // Some renderers cache highlights after clearSelection; refresh all rows to repaint the cleared layer.
    try {
      scope.term.refresh(0, scope.term.rows - 1)
    } catch {}
  }
  if (typeof document !== 'undefined') {
    const active = document.activeElement
    const hasOpenModal = !!document.querySelector('[role="dialog"][aria-modal="true"], [role="menu"]')
    const focusNeedsTerminalRestore =
      !hasOpenModal &&
      (!active ||
        active === document.body ||
        active === document.documentElement ||
        (active instanceof HTMLElement &&
          (Boolean(scope.selectionOverlay?.contains(active)) ||
            Boolean(scope.root?.contains(active)))))
    if (focusNeedsTerminalRestore) {
      // Restore focus to the terminal input before hiding the overlay so Copy, Cmd+C/Ctrl+Shift+C, and click-away never strand focus on BODY.
      focusLiveTerminalInput(scope)
    }
  }
  scope.selectionOverlay!.classList.remove('active')
  notify(scope, { type: 'set-select-mode', enabled: false })
}

export function enterSelect(scope: TerminalDocumentScope, col: number, absRow: number) {
  stopSurfaceTouchGestures(scope)
  resetSmoothScrollOffset(scope)
  scope.selMode = 'select'
  seedWordSelection(scope, col, absRow)
  scope.selectionOverlay!.classList.add('active')
  notify(scope, { type: 'set-select-mode', enabled: true })
  notify(scope, { type: 'haptic', kind: 'selection' })
  repositionOverlay(scope)
}
