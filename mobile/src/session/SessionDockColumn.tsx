import { lazy, Suspense, useCallback } from 'react'
import { Platform, View, StyleSheet } from 'react-native'
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler'
import Animated from 'react-native-reanimated'
import { useBackClaim } from '../navigation/use-back-claim'
import { mobilePrSidebarStylesSheet } from '../source-control/review/pull-request/mobile-pr-sidebar-styles'
import { useMobileDockResize } from './use-mobile-dock-resize'
import type { SessionDockPanelContentProps } from './SessionDockPanelContent'
import { useThemedStyles } from '../theme/themed-styles'

type Props = SessionDockPanelContentProps & { availableWidth: number }

// Panels load with the first dock open so phone sessions, which never dock, skip Source Control and Files code.
const SessionDockPanelContent = lazy(() =>
  import('./SessionDockPanelContent').then((module) => ({
    default: module.SessionDockPanelContent
  }))
)

// Keep drag width state in this subtree; terminal refits follow frame onLayout and need no width prop.
export function SessionDockColumn({
  activePanel,
  hostId,
  worktreeId,
  name,
  itemsOpen,
  itemsSlot,
  availableWidth,
  onRequestClose
}: Props) {
  const mobilePrSidebarStyles = useThemedStyles(mobilePrSidebarStylesSheet)
  const { widthStyle, resizeGesture } = useMobileDockResize(availableWidth)
  const handleClose = useCallback(() => {
    const placeSelector = `[data-testid="session-place-${activePanel}"]`
    const focusDockFallback = () => {
      if (Platform.OS !== 'web' || typeof document === 'undefined') {
        return
      }
      if (document.querySelector('[role="dialog"][aria-modal="true"], [role="menu"]')) {
        return
      }
      const isUsable = (el: HTMLElement | null): el is HTMLElement =>
        !!el &&
        el.isConnected &&
        el.getClientRects().length > 0 &&
        !el.closest('[aria-hidden="true"], [inert]')
      const target =
        [
          document.querySelector<HTMLElement>(placeSelector),
          document.querySelector<HTMLElement>('[data-testid="session-tabs-toggle-button"]'),
          document.querySelector<HTMLElement>('#orca-session-tab-sidebar [role="button"]')
        ].find(isUsable) ?? null
      target?.focus()
    }
    // Move focus off the panel's Close button synchronously before unmounting so web never drops to BODY.
    focusDockFallback()
    onRequestClose()
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          focusDockFallback()
        })
      })
    }
  }, [activePanel, onRequestClose])

  useBackClaim(
    Platform.OS === 'web'
      ? () => {
          const active = typeof document !== 'undefined' ? document.activeElement : null
          if (
            active instanceof HTMLElement &&
            (active.closest('.xterm') || active.dataset.orcaLiveTerminalInput === 'true')
          ) {
            return false
          }
          handleClose()
          return true
        }
      : null
  )

  return (
    <Animated.View style={[mobilePrSidebarStyles.dockColumn, widthStyle]}>
      {/* Dedicated drag handle over the dock's left border — a leaf overlay so the
          inner ScrollView can't intercept the gesture on Android. The native session has no
          gesture root above this column, so the strip brings its own. */}
      <GestureHandlerRootView style={styles.resizeHandle}>
        <GestureDetector gesture={resizeGesture}>
          <View style={StyleSheet.absoluteFill} />
        </GestureDetector>
      </GestureHandlerRootView>
      {/* The column frame paints at once; its panel fills in from local disk with no spinner. */}
      <Suspense fallback={null}>
        <SessionDockPanelContent
          activePanel={activePanel}
          hostId={hostId}
          worktreeId={worktreeId}
          name={name}
          itemsOpen={itemsOpen}
          itemsSlot={itemsSlot}
          onRequestClose={handleClose}
        />
      </Suspense>
    </Animated.View>
  )
}

const RESIZE_EDGE_WIDTH = 24

const styles = StyleSheet.create({
  // Elevate the absolute grab strip so Android scroll content cannot steal its drag.
  resizeHandle: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: RESIZE_EDGE_WIDTH,
    zIndex: 20,
    elevation: 20
  }
})
