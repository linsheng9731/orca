import { useEffect, useRef } from 'react'
import { BackHandler, Platform } from 'react-native'
import { useRouteShown } from './route-shown'

// True consumes, false falls through; null claims nothing.
export type BackClaim = (() => boolean) | null

const webEscapeStack: Array<() => boolean> = []
let webEscapeAttached = false

function onWebEscapeKeyDown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) {
    return
  }
  // Let a populated search input clear its query on first Escape before any outer Back/Escape claim dismisses its pane or subpage.
  const active = typeof document !== 'undefined' ? document.activeElement : null
  if (
    active instanceof HTMLInputElement &&
    active.dataset.orcaSearchInput === 'true' &&
    active.value.length > 0
  ) {
    return
  }
  for (let i = webEscapeStack.length - 1; i >= 0; i--) {
    if (webEscapeStack[i]?.()) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
  }
}

function registerWebEscapeClaim(handler: () => boolean): () => void {
  if (typeof window === 'undefined') {
    return () => {}
  }
  if (!webEscapeAttached) {
    // Capture phase so RNW TextInput's bubble-phase stopPropagation does not block Escape.
    window.addEventListener('keydown', onWebEscapeKeyDown, true)
    webEscapeAttached = true
  }
  webEscapeStack.push(handler)
  return () => {
    const idx = webEscapeStack.lastIndexOf(handler)
    if (idx !== -1) {
      webEscapeStack.splice(idx, 1)
    }
    if (webEscapeStack.length === 0 && webEscapeAttached) {
      window.removeEventListener('keydown', onWebEscapeKeyDown, true)
      webEscapeAttached = false
    }
  }
}

// Hold native Back registration across fresh handler closures; on desktop web bind Escape LIFO without touching RN Web's unsupported BackHandler.
export function useBackClaim(claim: BackClaim): void {
  // A covered screen (a level sliding away) passes Back to the one in front, as the page's claims do.
  const shown = useRouteShown()
  const latest = useRef(shown ? claim : null)
  // Update on commit before registering so replayed/discarded renders cannot replace the active handler.
  useEffect(() => {
    latest.current = shown ? claim : null
  })
  const claimed = claim !== null

  useEffect(() => {
    if (!claimed) {
      return
    }
    const invoke = () => latest.current?.() ?? false
    if (Platform.OS === 'web') {
      return registerWebEscapeClaim(invoke)
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', invoke)
    return () => subscription.remove()
  }, [claimed])
}
