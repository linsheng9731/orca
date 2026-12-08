import { useEffect, useRef } from 'react'
import { useGlobalSearchParams, useLocalSearchParams, usePathname, useRouter } from 'expo-router'
import { firstParam } from '../../src/navigation/route-param-reader'

function resolveOpenTarget(raw: string, hostId: string): string | null {
  if (!raw || !hostId) {
    return null
  }
  let candidate = raw
  if (candidate.startsWith('%2F') || candidate.startsWith('%2f')) {
    try {
      candidate = decodeURIComponent(candidate)
    } catch {
      return null
    }
  }
  const encodedPrefix = `/h/${encodeURIComponent(hostId)}/`
  const rawPrefix = `/h/${hostId}/`
  if (candidate.startsWith(encodedPrefix) || candidate.startsWith(rawPrefix)) {
    return candidate
  }
  return null
}

// Standalone browser replacement for mobile-web-shell host-stack hooks:
// consume ?open=<sessionHref> when arriving at /h/[hostId] from Home Activity/Agents/Bots.
export function useShellOpenTarget(): boolean {
  const router = useRouter()
  const pathname = usePathname()
  const { hostId: rawHostId } = useGlobalSearchParams<{ hostId?: string | string[] }>()
  const { open: rawOpen } = useLocalSearchParams<{ open?: string | string[] }>()
  const hostId = firstParam(rawHostId)
  const target = resolveOpenTarget(firstParam(rawOpen), hostId)
  const onHostIndex =
    hostId !== '' && (pathname === `/h/${hostId}` || pathname === `/h/${encodeURIComponent(hostId)}`)
  const shouldOpen = onHostIndex && target !== null
  const appliedRef = useRef<string | null>(null)

  useEffect(() => {
    if (!shouldOpen || target === null) {
      appliedRef.current = null
      return
    }
    if (appliedRef.current === target) {
      return
    }
    appliedRef.current = target
    router.replace(target)
  }, [router, shouldOpen, target])

  return shouldOpen
}

export function useReportedPageLocation(): void {}
