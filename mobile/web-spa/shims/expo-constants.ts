// Standalone browser shim for expo-constants.
const Constants = {
  expoConfig: {
    name: 'Orca Web',
    slug: 'orca-mobile',
    version: '0.0.73-web',
    extra: {}
  },
  manifest: null,
  manifest2: null,
  deviceName: typeof navigator !== 'undefined' ? navigator.userAgent : 'Browser',
  executionEnvironment: 'bare',
  appOwnership: null,
  sessionId: 'orca-web-spa',
  statusBarHeight: 0,
  platform: { web: {} }
}

export default Constants
export const ExecutionEnvironment = {
  Bare: 'bare',
  Standalone: 'standalone',
  StoreClient: 'storeClient'
} as const
