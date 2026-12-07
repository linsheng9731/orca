// Standalone browser shim for expo-notifications using Web Notification API where available.
export const AndroidImportance = {
  UNKNOWN: 0,
  UNSPECIFIED: 1,
  NONE: 2,
  MIN: 3,
  LOW: 4,
  DEFAULT: 5,
  HIGH: 6,
  MAX: 7
} as const

export const AndroidNotificationVisibility = {
  UNKNOWN: 0,
  PUBLIC: 1,
  PRIVATE: 2,
  SECRET: 3
} as const

export const DEFAULT_ACTION_IDENTIFIER = 'expo.modules.notifications.actions.DEFAULT'

export function setNotificationHandler(): void {}
export function clearLastNotificationResponse(): void {}
export async function clearLastNotificationResponseAsync(): Promise<void> {}
export async function getLastNotificationResponseAsync(): Promise<null> {
  return null
}
export function getLastNotificationResponse(): null {
  return null
}
export async function getPermissionsAsync() {
  const status =
    typeof Notification !== 'undefined' && Notification.permission === 'granted'
      ? 'granted'
      : typeof Notification !== 'undefined' && Notification.permission === 'denied'
        ? 'denied'
        : 'undetermined'
  return { status, granted: status === 'granted', canAskAgain: status !== 'denied', expires: 'never' }
}
export async function requestPermissionsAsync() {
  if (typeof Notification === 'undefined') {
    return { status: 'denied', granted: false, canAskAgain: false, expires: 'never' }
  }
  try {
    const res = await Notification.requestPermission()
    return { status: res, granted: res === 'granted', canAskAgain: res !== 'denied', expires: 'never' }
  } catch {
    return { status: 'denied', granted: false, canAskAgain: false, expires: 'never' }
  }
}
export async function setNotificationChannelAsync(): Promise<null> {
  return null
}
export async function getDevicePushTokenAsync(): Promise<{ type: string; data: string }> {
  return { type: 'web', data: '' }
}
export async function setBadgeCountAsync(): Promise<boolean> {
  return false
}
export async function getBadgeCountAsync(): Promise<number> {
  return 0
}
export async function scheduleNotificationAsync(request?: {
  content?: { title?: string | null; body?: string | null }
}): Promise<string> {
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && request?.content?.title) {
    try {
      new Notification(request.content.title, { body: request.content.body ?? undefined })
    } catch {
      // Ignore notification errors in restricted contexts.
    }
  }
  return `web-notif-${Date.now()}`
}
export async function dismissNotificationAsync(): Promise<void> {}
export async function dismissAllNotificationsAsync(): Promise<void> {}
export async function getPresentedNotificationsAsync(): Promise<unknown[]> {
  return []
}
export async function registerTaskAsync(): Promise<void> {}
export async function unregisterTaskAsync(): Promise<void> {}
export function addNotificationReceivedListener(): { remove: () => void } {
  return { remove: () => {} }
}
export function addNotificationResponseReceivedListener(): { remove: () => void } {
  return { remove: () => {} }
}
export function addPushTokenListener(): { remove: () => void } {
  return { remove: () => {} }
}
