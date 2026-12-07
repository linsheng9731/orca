// Standalone browser no-op shims for native-only Expo/RN packages and local modules.
import React from 'react'

// expo-splash-screen
export async function preventAutoHideAsync(): Promise<boolean> {
  return true
}
export async function hideAsync(): Promise<boolean> {
  return true
}
export function hide(): void {}
export function setOptions(): void {}

// expo-status-bar
export function StatusBar() {
  return null
}

// expo-task-manager
export function defineTask(): void {}
export async function isTaskRegisteredAsync(): Promise<boolean> {
  return false
}
export async function unregisterTaskAsync(): Promise<void> {}
export async function unregisterAllTasksAsync(): Promise<void> {}

// expo-keep-awake
export async function activateKeepAwakeAsync(): Promise<void> {}
export async function deactivateKeepAwake(): Promise<void> {}
export function useKeepAwake(): void {}

// expo-camera
export function CameraView() {
  return null
}
export function useCameraPermissions() {
  return [{ granted: false, status: 'denied', canAskAgain: false }, async () => ({ granted: false })] as const
}

// react-native-webview fallback (terminal uses TerminalWebView.web.tsx directly)
export const WebView = React.forwardRef(function WebViewFallback(
  props: { source?: { html?: string; uri?: string }; style?: unknown },
  _ref: unknown
) {
  if (props.source?.html) {
    return React.createElement('iframe', {
      srcDoc: props.source.html,
      sandbox: 'allow-scripts',
      style: { border: 0, width: '100%', height: '100%' }
    })
  }
  if (props.source?.uri) {
    return React.createElement('iframe', {
      src: props.source.uri,
      sandbox: 'allow-scripts allow-same-origin',
      style: { border: 0, width: '100%', height: '100%' }
    })
  }
  return null
})
export default WebView

// expo-modules-core
export function requireOptionalNativeModule() {
  return null
}
export function requireNativeModule() {
  return null
}
export class NativeModule {}
export class EventEmitter {
  addListener() {
    return { remove: () => {} }
  }
  removeAllListeners() {}
}

// Local mobile/modules/orca-* no-ops
export const OrcaGzipUtf8Codec = null
export const OrcaMobileWebShell = null
export const OrcaNotificationDismissal = null
export const OrcaPlayStorePresence = null
export const OrcaReservedRegions = null
export const OrcaWindowControlsInset = null
export function isInstalledFromPlayStore(): boolean {
  return false
}
export function dismissDeliveredNotifications(): Promise<void> {
  return Promise.resolve()
}
export function getReservedRegions() {
  return { top: 0, right: 0, bottom: 0, left: 0 }
}
export function getWindowControlsInset() {
  return { top: 0, right: 0, bottom: 0, left: 0 }
}

// orca-mobile-web-shell no-ops for standalone browser
export function claimSpareDocument() {
  return null
}
export async function discardSpareDocument(): Promise<void> {}
export async function prepareSpareDocument(): Promise<void> {}
export function generationStoreDirectory(): string {
  return 'web-fs://generations'
}
export async function warmUpWebShell(): Promise<void> {}
export async function shareFile(): Promise<boolean> {
  return false
}
export function canPresentDocument(): boolean {
  return false
}
export async function presentDocument(): Promise<boolean> {
  return false
}
export async function presentPdf(): Promise<boolean> {
  return false
}
export async function saveImageToPhotos(): Promise<boolean> {
  return false
}
export function currentWebViewProvider(): string | null {
  return null
}
export function OrcaMobileWebShellView() {
  return null
}
export function parseMobileWebShellLoadState() {
  return { phase: 'idle' }
}

