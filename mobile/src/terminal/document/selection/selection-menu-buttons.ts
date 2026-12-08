import type { TerminalDocumentScope } from '../document-scope'
import { notify } from '../host-bridge/host-notify'
import { cancelSelect, focusLiveTerminalInput } from './selection-mode'
import { repositionOverlay } from './selection-overlay'

function hasExternalInputSelection(scope: TerminalDocumentScope): boolean {
  if (typeof document === 'undefined') {
    return false
  }
  const active = document.activeElement
  if (
    !(active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) ||
    (scope.root && scope.root.contains(active))
  ) {
    return false
  }
  return (active.selectionStart ?? 0) !== (active.selectionEnd ?? 0)
}

function getActiveSelectionText(scope: TerminalDocumentScope): string {
  if (
    scope.selMode !== 'select' ||
    !scope.term ||
    !scope.selectionOverlay ||
    !scope.selectionOverlay.isConnected ||
    !scope.selectionOverlay.classList.contains('active')
  ) {
    return ''
  }
  if (hasExternalInputSelection(scope)) {
    return ''
  }
  return scope.term.getSelection ? scope.term.getSelection() : ''
}

export function startSelectionMenuButtons(scope: TerminalDocumentScope) {
  stopSelectionMenuButtons(scope)
  scope.btnCopy!.addEventListener('click', function (e) {
    e.preventDefault()
    e.stopPropagation()
    if (!scope.term) {
      return
    }
    const text = scope.term.getSelection ? scope.term.getSelection() : ''
    if (text && text.length > 0) {
      notify(scope, { type: 'selection', text: text })
      focusLiveTerminalInput(scope)
    } else {
      cancelSelect(scope)
    }
  })
  scope.btnSelAll!.addEventListener('click', function (e) {
    e.preventDefault()
    e.stopPropagation()
    if (!scope.term) {
      return
    }
    try {
      scope.term.selectAll()
      const b = scope.term.buffer.active
      scope.sel = {
        anchor: { col: 0, row: 0 },
        focus: { col: scope.term.cols - 1, row: b.length - 1 },
        activeHandle: null
      }
      repositionOverlay(scope)
    } catch {}
  })

  if (typeof document === 'undefined') {
    return
  }
  let lastCopyEventAt = 0
  const onCopy = (e: ClipboardEvent) => {
    const text = getActiveSelectionText(scope)
    if (!text) {
      return
    }
    e.clipboardData?.setData('text/plain', text)
    e.preventDefault()
    lastCopyEventAt = Date.now()
    notify(scope, { type: 'selection', text })
    focusLiveTerminalInput(scope)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.key.toLowerCase() !== 'c') {
      return
    }
    const isPlatformCopy = (e.metaKey && !e.ctrlKey) || (e.ctrlKey && e.shiftKey)
    if (!isPlatformCopy) {
      return
    }
    const text = getActiveSelectionText(scope)
    if (!text) {
      return
    }
    // Let Cmd+C dispatch the trusted browser copy event so clipboardData is populated; fall back on Ctrl+Shift+C or synthetic keydowns.
    setTimeout(() => {
      if (Date.now() - lastCopyEventAt > 80 && scope.selMode === 'select') {
        notify(scope, { type: 'selection', text })
        focusLiveTerminalInput(scope)
      }
    }, 0)
  }
  document.addEventListener('copy', onCopy, true)
  document.addEventListener('keydown', onKeyDown, true)
  scope.removeSelectionMenuButtons = () => {
    document.removeEventListener('copy', onCopy, true)
    document.removeEventListener('keydown', onKeyDown, true)
  }
}

export function stopSelectionMenuButtons(scope: TerminalDocumentScope) {
  scope.removeSelectionMenuButtons?.()
  scope.removeSelectionMenuButtons = null
}
