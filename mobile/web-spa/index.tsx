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
  getMobileColorScheme,
  getMobilePalette,
  subscribeMobileColorScheme
} from '../src/theme/mobile-theme'
import {
  getMobileAppearancePreference,
  startMobileAppearance
} from '../src/theme/mobile-appearance'
import { startMobileUiLanguage } from '../src/i18n/ui-language-preference'
import { getMobileUiLocale, subscribeMobileUiLanguage } from '../src/i18n/mobile-i18n'
import { RpcClientProvider } from '../src/transport/connection/client-context'
import { OrcaQueryProvider } from '../src/query/orca-query-provider'
import { SideRailProvider } from '../src/layout/side-rail'
import { PageFaultBoundary } from '../src/mobile-web-shell/bridge/page-lifecycle/page-fault-boundary'
// Synthesized at build time by scripts/build-web-spa.mjs
import routeContext from './route-manifest'

function syncDocumentBackground() {
  if (typeof document === 'undefined') {
    return
  }
  const palette = getMobilePalette()
  const scheme = getMobileColorScheme()
  const root = document.documentElement
  root.dataset.theme = scheme
  root.style.colorScheme = scheme
  root.style.backgroundColor = palette.bgBase
  root.style.setProperty('--orca-bg', palette.bgBase)
  root.style.setProperty('--orca-surface', palette.sheetSurface)
  root.style.setProperty('--orca-raised', palette.bgRaised)
  root.style.setProperty('--orca-hover', palette.translucentFill)
  root.style.setProperty('--orca-border', palette.separator)
  root.style.setProperty('--orca-ring', palette.accentBlue)
  root.style.setProperty('--orca-text', palette.textPrimary)
  root.style.setProperty('--orca-text-muted', palette.textMuted)
  root.style.setProperty(
    '--orca-scrollbar',
    scheme === 'dark' ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.18)'
  )
  root.style.setProperty(
    '--orca-scrollbar-hover',
    scheme === 'dark' ? 'rgba(255,255,255,0.34)' : 'rgba(0,0,0,0.34)'
  )
  document.body.style.backgroundColor = palette.bgBase
}

function setupSystemThemeSync() {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return
  }
  const mq = window.matchMedia('(prefers-color-scheme: dark)')
  applyMobileColorScheme(mq.matches ? 'dark' : 'light')
  syncDocumentBackground()
  subscribeMobileColorScheme(syncDocumentBackground)
  mq.addEventListener?.('change', (ev) => {
    if (getMobileAppearancePreference() === 'system') {
      applyMobileColorScheme(ev.matches ? 'dark' : 'light')
    }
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

function syncDocumentLanguage() {
  if (typeof document === 'undefined') {
    return
  }
  document.documentElement.lang = getMobileUiLocale()
}

async function boot() {
  setupSystemThemeSync()
  subscribeMobileUiLanguage(syncDocumentLanguage)
  await Promise.allSettled([startMobileAppearance(), startMobileUiLanguage()])
  syncDocumentBackground()
  syncDocumentLanguage()

  const rootEl = document.getElementById('root')
  if (!rootEl) {
    throw new Error('Missing #root mount element')
  }
  createRoot(rootEl).render(<ExpoRoot context={routeContext} wrapper={RootProviders} />)
}

void boot()
