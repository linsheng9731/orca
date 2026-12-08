import { createContext } from 'react'
import { Platform } from 'react-native'
import { readNativeChatQuotableSelection } from '../../../../../../src/shared/native-chat/input/quotes/native-chat-quote-selection'

/** Appends quoted text to the active chat composer and focuses it. */
export const MobileNativeChatQuoteContext = createContext<((text: string) => void) | null>(null)

/** Preserves an existing web text selection on mousedown so clicking Quote can quote the selected snippet. */
export const KEEP_QUOTE_SELECTION_PROPS: Record<string, unknown> =
  Platform.OS === 'web'
    ? {
        onMouseDown: (event: { preventDefault: () => void }) => {
          event.preventDefault()
        }
      }
    : {}

/** Reads a non-empty web selection inside chat history (if any) and clears it once consumed. */
export function consumeSelectedChatQuoteText(): string | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') {
    return null
  }
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
    return null
  }
  const quotable = readNativeChatQuotableSelection(document.body)?.text
  if (quotable) {
    selection.removeAllRanges()
    return quotable
  }
  const range = selection.getRangeAt(0)
  const common = range.commonAncestorContainer
  const element = common instanceof Element ? common : (common.parentElement ?? null)
  if (
    !element ||
    element.closest('input, textarea, [contenteditable="true"], [data-native-chat-secret]') ||
    !element.closest('[data-orca-selectable="true"]')
  ) {
    return null
  }
  const text = selection.toString().trim()
  if (!text) {
    return null
  }
  selection.removeAllRanges()
  return text
}
