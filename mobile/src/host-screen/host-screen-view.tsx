import { useCallback, useEffect, useState } from 'react'
import { Platform, View } from 'react-native'
import { CircleAlert } from 'lucide-react-native'
import { usePathname, useRouter } from 'expo-router'
import { MobileStateView } from '../components/feedback/MobileStateView'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { useResponsiveLayout } from '../layout/responsive-layout'
import {
  rememberWebRouteReturnFocus,
  useRestoreWebRouteFocus
} from '../navigation/web-route-focus'
import { SafeAreaView } from 'react-native-safe-area-context'
import { PageTitle, useCollapsingTitle } from '../components/nav-bar/PageTitle'
import { hostScreenStylesSheet as stylesSheet } from './host-screen-styles'
import { HostBottomBar } from './host-bottom-bar'
import { HostConnectionStatus, HostScreenHeader } from './host-screen-header'
import { HostScreenOverlays } from './host-screen-overlays'
import { HostWorkspaceList } from './workspace-list/host-workspace-list'
import type { HostScreenController } from './use-host-screen-controller'
import { useThemedStyles } from '../theme/themed-styles'

export function HostScreenView({ controller }: { controller: HostScreenController }) {
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  const router = useRouter()
  const pathname = usePathname()
  const isHostRootRoute = /^\/h\/[^/]+\/?$/.test(pathname)
  const { isWideLayout } = useResponsiveLayout()
  const desktopTopToolbar = Platform.OS === 'web' && isWideLayout
  const [bottomBarHeight, setBottomBarHeight] = useState(0)
  const listRef = controller.activeWorktreeScroll.sectionListRef
  const scrollTo = useCallback(
    (offset: number) =>
      listRef.current?.getScrollResponder()?.scrollTo({ y: offset, animated: true }),
    [listRef]
  )
  const collapsingTitle = useCollapsingTitle(scrollTo)
  useRestoreWebRouteFocus('host-not-found')
  useRestoreWebRouteFocus('host')
  const pageTitleText = controller.state.error
    ? controller.state.error
    : isHostRootRoute
      ? controller.hostDisplay.title
      : null
  useEffect(() => {
    if (Platform.OS !== 'web' || !pageTitleText || typeof document === 'undefined') {
      return undefined
    }
    const previous = document.title
    document.title = `${pageTitleText} — Orca`
    return () => {
      document.title = previous
    }
  }, [pageTitleText])
  if (controller.state.error) {
    return (
      <View style={styles.container}>
        <MobileStateView
          icon={CircleAlert}
          title={controller.state.error}
          message={t(
            'hostScreen.notFoundDetail',
            'This computer is not paired in this browser. Pair it or return to your computers list.'
          )}
          action={{
            testID: 'host-not-found-pair-button',
            label: t('home.computers.pairComputer', 'Pair a computer'),
            onPress: () => {
              rememberWebRouteReturnFocus(
                'host-not-found',
                '[data-testid="host-not-found-pair-button"]'
              )
              rememberWebRouteReturnFocus(
                'pair-scan',
                '[data-testid="pair-code-input"], [data-testid="pair-back-button"]'
              )
              router.push('/pair-scan')
            }
          }}
          secondaryAction={{
            label: t('hostScreen.backToComputers', 'Back to computers'),
            onPress: () => {
              rememberWebRouteReturnFocus(
                'home',
                '[role="tab"][aria-selected="true"], #orca-home-tab-feed, [data-testid="home-pair-button"]'
              )
              controller.actions.leaveHost()
            }
          }}
        />
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <SafeAreaView style={styles.topChromeSafeArea} edges={['top']}>
        <HostScreenHeader controller={controller} collapsingTitle={collapsingTitle} />
      </SafeAreaView>
      {desktopTopToolbar ? (
        <HostBottomBar inline controller={controller} onCoveredHeightChange={setBottomBarHeight} />
      ) : null}
      <HostWorkspaceList
        controller={controller}
        bottomBarHeight={desktopTopToolbar ? 0 : bottomBarHeight}
        pageTitle={{
          element: (
            <PageTitle
              title={controller.hostDisplay.title}
              subtitle={<HostConnectionStatus controller={controller} withReconnect />}
              onLayout={collapsingTitle.onTitleLayout}
            />
          ),
          collapsing: collapsingTitle
        }}
      />
      {!desktopTopToolbar ? (
        <HostBottomBar controller={controller} onCoveredHeightChange={setBottomBarHeight} />
      ) : null}
      <HostScreenOverlays controller={controller} />
    </View>
  )
}
