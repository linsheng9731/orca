// Standalone browser shim for expo-secure-store backed by localStorage.
export const WHEN_UNLOCKED = 0
export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 1
export const AFTER_FIRST_UNLOCK = 2
export const AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY = 3
export const ALWAYS = 4
export const ALWAYS_THIS_DEVICE_ONLY = 5
export const WHEN_PASSCODE_SET_THIS_DEVICE_ONLY = 6

export type SecureStoreOptions = {
  keychainAccessible?: number
  keychainService?: string
  requireAuthentication?: boolean
  authenticationPrompt?: string
}

function storageKey(key: string, options?: SecureStoreOptions): string {
  const service = options?.keychainService ?? 'default'
  return `orca:secure-store:${service}:${key}`
}

function getStorage(): Storage | null {
  try {
    return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null
  } catch {
    return null
  }
}

export async function isAvailableAsync(): Promise<boolean> {
  return getStorage() !== null
}

export async function getItemAsync(
  key: string,
  options?: SecureStoreOptions
): Promise<string | null> {
  return getStorage()?.getItem(storageKey(key, options)) ?? null
}

export async function setItemAsync(
  key: string,
  value: string,
  options?: SecureStoreOptions
): Promise<void> {
  const storage = getStorage()
  if (!storage) {
    throw new Error('localStorage is unavailable')
  }
  storage.setItem(storageKey(key, options), value)
}

export async function deleteItemAsync(
  key: string,
  options?: SecureStoreOptions
): Promise<void> {
  getStorage()?.removeItem(storageKey(key, options))
}

export function getItem(key: string, options?: SecureStoreOptions): string | null {
  return getStorage()?.getItem(storageKey(key, options)) ?? null
}

export function setItem(key: string, value: string, options?: SecureStoreOptions): void {
  getStorage()?.setItem(storageKey(key, options), value)
}
