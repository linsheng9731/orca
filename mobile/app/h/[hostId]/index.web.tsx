import { useLocalSearchParams, usePathname } from 'expo-router'
import { WorkspaceDetailPlaceholder } from '../../../src/worktree/row-presentation/WorkspaceDetailPlaceholder'
import { HostScreen } from '../../../src/host-screen/HostScreen'
import { useHostProfile } from '../../../src/host-catalog/use-host-profile'
import { useResponsiveLayout } from '../../../src/layout/responsive-layout'
import { usePageOwnsHostArea } from '../../../src/mobile-web-shell/routing/page-owns-host-area'
import { firstParam, hostIdFromPathname } from '../../../src/navigation/route-param-reader'

// Render screen directly: native sibling imports a shell module that throws in browsers, and manifest imports every route.
export default function HostWorktreeRoute() {
  // The placeholder only beside a paired host's sidebar: unpaired deep links must render HostScreen's recovery view.
  const params = useLocalSearchParams<{ hostId?: string | string[] }>()
  const pathname = usePathname()
  const hostId = firstParam(params.hostId) || hostIdFromPathname(pathname) || ''
  const hostProfile = useHostProfile(hostId)
  const ownsHostArea = usePageOwnsHostArea()
  const { isWideLayout } = useResponsiveLayout()
  return ownsHostArea && isWideLayout && hostProfile !== null ? (
    <WorkspaceDetailPlaceholder />
  ) : (
    <HostScreen />
  )
}
