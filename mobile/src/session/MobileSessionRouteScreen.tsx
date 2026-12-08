import { useState } from 'react'
import { MobileSessionSurface } from './MobileSessionSurface'
import { useMobileSessionController } from './use-mobile-session-controller'
import { View } from 'react-native'
import { MobileStateView } from '../components/feedback/MobileStateView'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { stylesSheet } from './mobile-session-styles'
import { useThemedStyles } from '../theme/themed-styles'

// Keep the screen importable by the page; native route modules mount the shell.
export function MobileSessionRouteScreen() {
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  const controller = useMobileSessionController()
  const [surfaceReady, setSurfaceReady] = useState(false)
  const readyNow =
    controller.nativeChatController.sessionViewReady &&
    (controller.showNativeChat ||
      (controller.terminalPreferencesReady && controller.accessoryPreferencesReady))
  // Once shown, preserve mounted panes even if a view switch exposes pending preferences.
  if (!surfaceReady && readyNow) {
    setSurfaceReady(true)
  }
  if (!surfaceReady && !readyNow) {
    return (
      <View style={styles.container}>
        <MobileStateView
          loading
          title={t('session.routeScreen.openingWorkspace', 'Opening workspace')}
        />
      </View>
    )
  }
  return <MobileSessionSurface controller={controller} />
}
