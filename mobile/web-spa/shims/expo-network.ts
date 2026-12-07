// Standalone browser shim for expo-network backed by navigator.onLine.
export const NetworkStateType = {
  NONE: 'NONE',
  UNKNOWN: 'UNKNOWN',
  CELLULAR: 'CELLULAR',
  WIFI: 'WIFI',
  BLUETOOTH: 'BLUETOOTH',
  ETHERNET: 'ETHERNET',
  WIMAX: 'WIMAX',
  VPN: 'VPN',
  OTHER: 'OTHER'
} as const

export type NetworkState = {
  type?: string
  isConnected?: boolean
  isInternetReachable?: boolean
}

function currentState(): NetworkState {
  const online = typeof navigator === 'undefined' ? true : navigator.onLine
  return {
    type: online ? NetworkStateType.WIFI : NetworkStateType.NONE,
    isConnected: online,
    isInternetReachable: online
  }
}

export async function getNetworkStateAsync(): Promise<NetworkState> {
  return currentState()
}

export async function getIpAddressAsync(): Promise<string> {
  return '127.0.0.1'
}

export async function isAirplaneModeEnabledAsync(): Promise<boolean> {
  return false
}

export function addNetworkStateListener(listener: (state: NetworkState) => void): { remove: () => void } {
  if (typeof window === 'undefined') {
    return { remove: () => {} }
  }
  const emit = () => listener(currentState())
  window.addEventListener('online', emit)
  window.addEventListener('offline', emit)
  return {
    remove: () => {
      window.removeEventListener('online', emit)
      window.removeEventListener('offline', emit)
    }
  }
}
