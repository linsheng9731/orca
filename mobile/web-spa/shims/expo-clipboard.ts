// Standalone browser shim for expo-clipboard backed by navigator.clipboard.
export const ContentType = {
  PLAIN_TEXT: 'plain-text',
  HTML: 'html',
  IMAGE: 'image',
  URL: 'url'
} as const

export async function setStringAsync(text: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
    return false
  }
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

export async function getStringAsync(): Promise<string> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.readText) {
    return ''
  }
  try {
    return await navigator.clipboard.readText()
  } catch {
    return ''
  }
}

export async function hasStringAsync(): Promise<boolean> {
  const text = await getStringAsync()
  return text.length > 0
}

export async function hasImageAsync(): Promise<boolean> {
  return false
}

export async function getImageAsync(): Promise<{ data: string; size: { width: number; height: number } } | null> {
  return null
}

export async function setImageAsync(_base64Image: string): Promise<void> {}

export function addClipboardListener(): { remove: () => void } {
  return { remove: () => {} }
}
