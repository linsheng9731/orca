import { useCallback, useEffect, useRef, useState } from 'react'
import { Platform, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Monitor } from 'lucide-react-native'
import { MobileStateView } from '../components/feedback/MobileStateView'
import { PickerModal } from '../components/sheets/PickerModal'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { hostPickerOptions } from '../host-catalog/selection/use-connected-host-picker'
import { selectConnectableHostProfiles } from '../host-catalog/host-catalog-selection'
import { loadHostCatalog } from '../host-catalog/host-store'
import type { HostProfile } from '../host-catalog/host-profile'
import { useBackClaim } from '../navigation/use-back-claim'
import { useMobileColors } from '../theme/use-mobile-color-scheme'

// Keep picker and loading drawer in the overlay’s window so the load can start as selection leaves.
export function NewWorkspaceHostPicker({
  hostIds,
  onPick
}: {
  hostIds: readonly string[]
  onPick: (hostId: string) => void
}) {
  const t = useMobileTranslation()
  const router = useRouter()
  const colors = useMobileColors()
  const offeredState = useOfferedHosts(hostIds)
  const [fallbackAll, setFallbackAll] = useState(false)
  const hosts =
    offeredState === null
      ? null
      : fallbackAll
        ? offeredState.connectable
        : offeredState.offered
  const connectable = offeredState?.connectable ?? []
  const [open, setOpen] = useState(true)
  const pickedRef = useRef(false)
  const leaveRoute = useCallback(() => {
    if (router.canGoBack()) {
      router.back()
    } else {
      router.replace('/')
    }
  }, [router])
  // Direct /new-workspace visits with one paired host open its create sheet directly without a redundant picker.
  const singleHost = hosts !== null && hosts.length === 1 ? hosts[0]! : null
  useEffect(() => {
    if (!singleHost || pickedRef.current) {
      return
    }
    pickedRef.current = true
    setOpen(false)
    onPick(singleHost.id)
  }, [singleHost, onPick])
  // Exit if no usable desktop remains on native; on web direct visits render an actionable empty state instead of a blank page.
  const nothingToPick = hosts !== null && hosts.length === 0
  const requestedUnavailable = nothingToPick && connectable.length > 0
  useEffect(() => {
    if (nothingToPick && Platform.OS !== 'web') {
      router.back()
    }
  }, [nothingToPick, router])
  useBackClaim(
    Platform.OS === 'web' && nothingToPick
      ? () => {
          leaveRoute()
          return true
        }
      : null
  )
  if (nothingToPick && Platform.OS === 'web') {
    if (requestedUnavailable) {
      const onlyHost = connectable.length === 1 ? connectable[0]! : null
      return (
        <View style={{ flex: 1, backgroundColor: colors.bgBase }}>
          <MobileStateView
            icon={Monitor}
            title={t('newWorkspace.hostPicker.computerUnavailableTitle', 'Computer unavailable')}
            message={t(
              'newWorkspace.hostPicker.computerUnavailableMessage',
              'The requested computer is not paired or is no longer available.'
            )}
            action={
              onlyHost
                ? {
                    testID: 'new-workspace-use-paired-button',
                    label: t('newWorkspace.hostPicker.useComputer', 'Use {{name}}', {
                      name: onlyHost.name
                    }),
                    onPress: () => {
                      pickedRef.current = true
                      setOpen(false)
                      onPick(onlyHost.id)
                    }
                  }
                : {
                    testID: 'new-workspace-choose-computer-button',
                    label: t('newWorkspace.hostPicker.chooseComputer', 'Choose a computer'),
                    onPress: () => {
                      setFallbackAll(true)
                      setOpen(true)
                    }
                  }
            }
            secondaryAction={{
              label: t('hostScreen.backToComputers', 'Back to computers'),
              onPress: leaveRoute
            }}
          />
        </View>
      )
    }
    return (
      <View style={{ flex: 1, backgroundColor: colors.bgBase }}>
        <MobileStateView
          icon={Monitor}
          title={t('newWorkspace.hostPicker.noComputersTitle', 'No computers paired')}
          message={t(
            'newWorkspace.hostPicker.noComputersMessage',
            'Pair a desktop computer to create a new workspace.'
          )}
          action={{
            testID: 'new-workspace-pair-button',
            label: t('home.computers.pairComputer', 'Pair a computer'),
            onPress: () => router.push('/pair-scan')
          }}
          secondaryAction={{
            label: t('hostScreen.backToComputers', 'Back to computers'),
            onPress: leaveRoute
          }}
        />
      </View>
    )
  }
  return (
    <PickerModal
      title={t('newWorkspace.hostPicker.newWorkspaceOn', 'New workspace on')}
      visible={hosts !== null && hosts.length > 1 && open}
      options={hostPickerOptions(hosts ?? [])}
      selected=""
      selectOnFocus={false}
      onSelect={(hostId) => {
        pickedRef.current = true
        setOpen(false)
        onPick(hostId)
      }}
      onClose={() => setOpen(false)}
      onAfterClose={() => {
        if (!pickedRef.current) {
          leaveRoute()
        }
      }}
    />
  )
}

// Preserve offered order; when opened directly without hostIds, fall back to all connectable paired hosts.
function useOfferedHosts(
  hostIds: readonly string[]
): { offered: HostProfile[]; connectable: HostProfile[] } | null {
  const [state, setState] = useState<{
    offered: HostProfile[]
    connectable: HostProfile[]
  } | null>(null)
  const key = hostIds.join(',')
  useEffect(() => {
    let live = true
    void loadHostCatalog()
      .then((catalog) => {
        const connectable = selectConnectableHostProfiles(catalog)
        if (!key) {
          return { offered: connectable, connectable }
        }
        const profiles = new Map(connectable.map((host) => [host.id, host] as const))
        const offered = key.split(',').flatMap((hostId) => profiles.get(hostId) ?? [])
        return { offered, connectable }
      })
      .catch(() => ({ offered: [], connectable: [] }))
      .then((result) => {
        if (live) {
          setState(result)
        }
      })
    return () => {
      live = false
    }
  }, [key])
  return state
}
