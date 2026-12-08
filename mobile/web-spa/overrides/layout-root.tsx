// Standalone browser root layout (decoupled from native mobile-web-shell bridge).
import { useMemo } from 'react'
import { useWindowDimensions, View } from 'react-native'
import { Slot, usePathname } from 'expo-router'
import { SafeAreaFrameContext, SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { DetailCardHostProvider } from '../../src/components/detail-cards/detail-card-host'
import { SideSafeArea } from '../../src/layout/side-safe-area'
import { useWebRouteEntryFocus } from '../../src/navigation/web-route-focus'
import { themedStyleSheet, useThemedStyles } from '../../src/theme/themed-styles'
import { isOverlayPageRoute } from '../../src/new-workspace/overlay-page-route'

const ZERO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 } as const

export default function StandaloneWebRootLayout() {
  const styles = useThemedStyles(stylesSheet)
  const { width, height } = useWindowDimensions()
  const pathname = usePathname()
  const transparent = isOverlayPageRoute(pathname)
  useWebRouteEntryFocus(pathname)
  const frame = useMemo(() => ({ x: 0, y: 0, width, height }), [width, height])

  return (
    <SafeAreaFrameContext.Provider value={frame}>
      <SafeAreaInsetsContext.Provider value={ZERO_INSETS}>
        <View style={[styles.root, transparent && styles.transparent]}>
          <DetailCardHostProvider>
            <SideSafeArea>
              <Slot />
            </SideSafeArea>
          </DetailCardHostProvider>
        </View>
      </SafeAreaInsetsContext.Provider>
    </SafeAreaFrameContext.Provider>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  root: {
    flex: 1,
    backgroundColor: colors.bgBase
  },
  transparent: {
    backgroundColor: 'transparent'
  }
}))
