// Browser-safe keyboard-occlusion override that uses visualViewport (`keyboard-occlusion.web.ts`)
// and adds the `useSoftKeyboard()` hook expected by native-originated root screens.
import { useEffect, useState } from 'react'
import { subscribeSoftKeyboard } from '../../src/platform/keyboard/keyboard-occlusion.web'

export * from '../../src/platform/keyboard/keyboard-occlusion.web'

export type SoftKeyboardState = { readonly height: number; readonly visible: boolean }
const CLOSED: SoftKeyboardState = { height: 0, visible: false }

export function useSoftKeyboard(): SoftKeyboardState {
  const [keyboard, setKeyboard] = useState<SoftKeyboardState>(CLOSED)
  useEffect(
    () =>
      subscribeSoftKeyboard(
        (height) => setKeyboard({ height: Math.max(0, height), visible: true }),
        () => setKeyboard(CLOSED)
      ),
    []
  )
  return keyboard
}
