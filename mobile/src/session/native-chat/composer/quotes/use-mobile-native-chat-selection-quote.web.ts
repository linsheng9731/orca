import { useSyncExternalStore } from 'react'
import { readNativeChatQuotableSelection } from '../../../../../../src/shared/native-chat/input/quotes/native-chat-quote-selection'

// Read only when the selection settles, not mid-drag or per render: mounting the tab shifts
// transcript height and can blank Chromium's live selection if triggered while dragging.
let quote: string | null = null
let subscriberCount = 0

function subscribe(onChange: () => void): () => void {
  let pointerDown = false
  const update = () => {
    const next = readQuote()
    if (next !== quote) {
      quote = next
      onChange()
    }
  }
  const onSelectionChange = () => {
    if (pointerDown) {
      return
    }
    update()
  }
  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) {
      return
    }
    const target = event.target instanceof Element ? event.target : null
    if (target?.closest('[data-testid="selection-quote-tab"]')) {
      return
    }
    pointerDown = true
    if (quote !== null) {
      quote = null
      onChange()
    }
  }
  const onPointerEnd = () => {
    if (!pointerDown) {
      return
    }
    pointerDown = false
    update()
  }
  subscriberCount += 1
  quote = readQuote()
  document.addEventListener('selectionchange', onSelectionChange)
  document.addEventListener('pointerdown', onPointerDown, true)
  window.addEventListener('pointerup', onPointerEnd, true)
  window.addEventListener('pointercancel', onPointerEnd, true)
  return () => {
    document.removeEventListener('selectionchange', onSelectionChange)
    document.removeEventListener('pointerdown', onPointerDown, true)
    window.removeEventListener('pointerup', onPointerEnd, true)
    window.removeEventListener('pointercancel', onPointerEnd, true)
    subscriberCount -= 1
    // Unwatched selection changes never reach the cache, so a later mount must not render it.
    if (subscriberCount === 0) {
      quote = null
    }
  }
}

const noopSubscribe = (): (() => void) => () => {}

const readQuote = (): string | null => readNativeChatQuotableSelection(document.body)?.text ?? null

/** The agent-reply passage the page's selection holds, as desktop's Add to chat reads it; null otherwise. */
export function useMobileNativeChatSelectionQuote(enabled = true): string | null {
  return useSyncExternalStore(
    enabled ? subscribe : noopSubscribe,
    () => (enabled ? quote : null)
  )
}
