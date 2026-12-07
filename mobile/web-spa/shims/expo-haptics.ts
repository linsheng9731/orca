// Standalone browser no-op shim for expo-haptics.
export const ImpactFeedbackStyle = {
  Light: 'light',
  Medium: 'medium',
  Heavy: 'heavy',
  Rigid: 'rigid',
  Soft: 'soft'
} as const

export const NotificationFeedbackType = {
  Success: 'success',
  Warning: 'warning',
  Error: 'error'
} as const

export const AndroidHaptics = {
  Confirm: 'confirm',
  Reject: 'reject',
  Context_Click: 'context-click',
  Long_Press: 'long-press',
  Keyboard_Tap: 'keyboard-tap'
} as const

export async function impactAsync(): Promise<void> {}
export async function selectionAsync(): Promise<void> {}
export async function notificationAsync(): Promise<void> {}
export async function performAndroidHapticsAsync(): Promise<void> {}
