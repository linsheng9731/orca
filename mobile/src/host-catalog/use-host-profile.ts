import { useEffect, useState } from 'react'
import { loadHosts } from './host-store'
import type { HostProfile } from './host-profile'

// Cache paired hosts in memory so returning from root routes (/connection-log, /settings) mounts /h with sidebar synchronously on frame 0.
const cachedHostProfiles = new Map<string, HostProfile>()

/** The stored profile for a paired host; null while loading or when unknown. '' reads nothing. */
export function useHostProfile(hostId: string): HostProfile | null {
  const [host, setHost] = useState<HostProfile | null>(() =>
    hostId ? (cachedHostProfiles.get(hostId) ?? null) : null
  )
  useEffect(() => {
    let stale = false
    if (!hostId) {
      setHost(null)
      return
    }
    setHost(cachedHostProfiles.get(hostId) ?? null)
    loadHosts().then(
      (hosts) => {
        cachedHostProfiles.clear()
        for (const profile of hosts) {
          cachedHostProfiles.set(profile.id, profile)
        }
        if (!stale) {
          setHost(hosts.find((profile) => profile.id === hostId) ?? null)
        }
      },
      () => {}
    )
    return () => {
      stale = true
    }
  }, [hostId])
  return host
}
