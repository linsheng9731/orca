import {
  canonicalExecutionHostId,
  type ExecutionHostId
} from '../../../src/shared/execution-host/execution-host'

// Use the first repeated Expo query value; array coercion would encode a,b as one valid but nonexistent host segment. Keep this free of screen/git-status imports.
export function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '')
}

export function readWorkspaceRouteExecutionHost(
  value: string | string[] | undefined
): ExecutionHostId | undefined {
  // Expo can decode the host segment inside the route param before we match the desktop catalog.
  return canonicalExecutionHostId(firstParam(value)) ?? undefined
}

// Recover the /h/:hostId segment from the path when web Slot history navigation omits route params.
export function hostIdFromPathname(pathname: string): string | undefined {
  const candidate = pathname.startsWith('/h/')
    ? pathname
    : typeof window !== 'undefined'
      ? window.location.pathname
      : ''
  const match = /^\/h\/([^/?#]+)/.exec(candidate)
  const raw = match?.[1]
  if (!raw || raw === 'undefined') {
    return undefined
  }
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}
