// Standalone browser SPA entry for Orca Mobile (Expo Router + React Native Web, no native bridge).
import '../web-entry/install-older-webview-polyfills'
import { type PropsWithChildren, useMemo } from 'react'
import { useWindowDimensions } from 'react-native'
// @ts-expect-error -- react-dom/client has no @types/react-dom in mobile workspace
import { createRoot } from 'react-dom/client'
import { ExpoRoot } from 'expo-router'
import { SafeAreaFrameContext, SafeAreaInsetsContext } from 'react-native-safe-area-context'
import {
  applyMobileColorScheme,
  getMobilePalette,
  subscribeMobileColorScheme
} from '../src/theme/mobile-theme'
import { startMobileAppearance } from '../src/theme/mobile-appearance'
import { startMobileUiLanguage } from '../src/i18n/ui-language-preference'
import { RpcClientProvider } from '../src/transport/connection/client-context'
import { OrcaQueryProvider } from '../src/query/orca-query-provider'
import { SideRailProvider } from '../src/layout/side-rail'
import { PageFaultBoundary } from '../src/mobile-web-shell/bridge/page-lifecycle/page-fault-boundary'
// Synthesized at build time by scripts/build-web-spa.mjs
import routeContext from './route-manifest'

function syncDocumentBackground() {
  if (typeof document === 'undefined') return
  const bg = getMobilePalette().bgBase
  document.documentElement.style.backgroundColor = bg
  document.body.style.backgroundColor = bg
}

function setupSystemThemeSync() {
  if (typeof window === 'undefined' || !window.matchMedia) return
  const mq = window.matchMedia('(prefers-color-scheme: dark)')
  applyMobileColorScheme(mq.matches ? 'dark' : 'light')
  syncDocumentBackground()
  subscribeMobileColorScheme(syncDocumentBackground)
  mq.addEventListener?.('change', (ev) => {
    applyMobileColorScheme(ev.matches ? 'dark' : 'light')
  })
}

const ZERO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 } as const

function RootProviders({ children }: PropsWithChildren) {
  const { width, height } = useWindowDimensions()
  const frame = useMemo(() => ({ x: 0, y: 0, width, height }), [width, height])
  return (
    <PageFaultBoundary onFault={(error) => console.error('[orca-web-spa] render fault', error)}>
      <SafeAreaFrameContext.Provider value={frame}>
        <SafeAreaInsetsContext.Provider value={ZERO_INSETS}>
          <RpcClientProvider>
            <OrcaQueryProvider>
              <SideRailProvider>{children}</SideRailProvider>
            </OrcaQueryProvider>
          </RpcClientProvider>
        </SafeAreaInsetsContext.Provider>
      </SafeAreaFrameContext.Provider>
    </PageFaultBoundary>
  )
}

async function boot() {
  setupSystemThemeSync()
  await Promise.allSettled([startMobileAppearance(), startMobileUiLanguage()])
  syncDocumentBackground()

  const rootEl = document.getElementById('root')
  if (!rootEl) {
    throw new Error('Missing #root mount element')
  }
  createRoot(rootEl).render(<ExpoRoot context={routeContext} wrapper={RootProviders} />)
}

void boot()
