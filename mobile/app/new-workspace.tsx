import { useEffect, useState } from 'react'
import { Platform } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { useMobileTranslation } from '../src/i18n/use-mobile-translation'
import { firstParam } from '../src/navigation/route-param-reader'
import { NewWorkspaceHostPicker } from '../src/new-workspace/NewWorkspaceHostPicker'
import { NewWorkspaceOverlay } from '../src/new-workspace/NewWorkspaceOverlay'
import { readOfferedHostIds } from '../src/new-workspace/new-workspace-overlay-route'

/** Home's New Workspace, over Home: which desktop, then that desktop's Create Workspace drawer. */
export default function NewWorkspaceOverlayRoute() {
  const t = useMobileTranslation()
  const params = useLocalSearchParams<{ hostIds?: string | string[] }>()
  const [offered] = useState(() => readOfferedHostIds(firstParam(params.hostIds)))
  const [hostId, setHostId] = useState<string | null>(null)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      return undefined
    }
    const nextTitle = `${t('components.newWorktreeFormSheet.newWorkspace', 'New workspace')} — Orca`
    const previous = document.title
    document.title = nextTitle
    return () => {
      if (document.title === nextTitle && previous && previous !== nextTitle) {
        document.title = previous
      }
    }
  }, [t])
  return (
    <>
      {hostId !== null ? null : <NewWorkspaceHostPicker hostIds={offered} onPick={setHostId} />}
      {hostId === null ? null : <NewWorkspaceOverlay hostId={hostId} />}
    </>
  )
}
