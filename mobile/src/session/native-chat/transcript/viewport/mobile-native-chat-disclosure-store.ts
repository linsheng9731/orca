// Store disclosures above recycled transcript rows so opened tools remain open when rows remount.

import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore
} from 'react'
import { setBoundedScopeCacheEntry } from '../../../../../../src/shared/native-chat/input/composer/native-chat-scope-cache'
import { MobileNativeChatScrollRoots } from './mobile-native-chat-scroll-roots'
import { MAX_CACHED_TRANSCRIPTS } from '../persistence/mobile-native-chat-transcript-cache'
import type { MobileNativeChatRootPosition } from './mobile-native-chat-scroll-root-handle'

export type MobileNativeChatRunScroll = MobileNativeChatRootPosition

export type MobileNativeChatDisclosureStore = {
  read: (key: string) => boolean | undefined
  write: (key: string, open: boolean) => void
  subscribeKey?: (key: string, listener: () => void) => () => void
  // Keep scroll offsets outside React state so scrolling a run cannot rerender the transcript.
  runScroll: Map<string, MobileNativeChatRunScroll>
  roots: MobileNativeChatScrollRoots
}

export const MobileNativeChatDisclosureContext =
  createContext<MobileNativeChatDisclosureStore | null>(null)

/** The transcript row a Markdown body draws in, so reader choices inside it outlive the row's mount. */
export const MobileNativeChatMarkdownRowKeyContext = createContext<string | undefined>(undefined)

export const MAX_DISCLOSURES = 512

type DisclosureMemory = {
  open: Map<string, boolean>
  runScroll: Map<string, MobileNativeChatRunScroll>
}

function createDisclosureStore({
  open,
  runScroll
}: DisclosureMemory): MobileNativeChatDisclosureStore {
  const roots = new MobileNativeChatScrollRoots(runScroll, MAX_DISCLOSURES)
  const listeners = new Map<string, Set<() => void>>()
  return {
    read: (key) => open.get(key),
    write(key, next) {
      if (!next) {
        roots.forget(key)
      }
      if (open.get(key) === next) {
        return
      }
      open.delete(key)
      open.set(key, next)
      if (open.size > MAX_DISCLOSURES) {
        const oldest = open.keys().next().value
        if (oldest !== undefined) {
          open.delete(oldest)
          listeners.get(oldest)?.forEach((listener) => listener())
        }
      }
      listeners.get(key)?.forEach((listener) => listener())
    },
    subscribeKey(key, listener) {
      let subscribers = listeners.get(key)
      if (!subscribers) {
        subscribers = new Set()
        listeners.set(key, subscribers)
      }
      subscribers.add(listener)
      return () => {
        subscribers.delete(listener)
        if (subscribers.size === 0) {
          listeners.delete(key)
        }
      }
    },
    runScroll,
    roots
  }
}

export function useMobileNativeChatDisclosures(scopeKey: string): MobileNativeChatDisclosureStore {
  // One view serves every tab, so each chat keeps what the reader opened, under the run keys this view gave it.
  const [kept] = useState(() => new Map<string, DisclosureMemory>())
  const { memory, store } = useMemo(() => {
    const memory = kept.get(scopeKey) ?? { open: new Map(), runScroll: new Map() }
    return { memory, store: createDisclosureStore(memory) }
  }, [kept, scopeKey])
  useLayoutEffect(() => {
    setBoundedScopeCacheEntry(kept, scopeKey, memory, MAX_CACHED_TRANSCRIPTS)
    return () => store.roots.dispose()
  }, [kept, scopeKey, memory, store])
  return store
}

export function useMobileNativeChatDisclosure(
  key: string | undefined,
  initialOpen: boolean
): [boolean, (next: boolean) => void] {
  const store = useContext(MobileNativeChatDisclosureContext)
  const [local, setLocal] = useState({ key, initialOpen, open: initialOpen })
  const localOpen =
    local.key === key && local.initialOpen === initialOpen ? local.open : initialOpen
  const subscribe = useCallback(
    (listener: () => void) => {
      if (key !== undefined && store?.subscribeKey) {
        return store.subscribeKey(key, listener)
      }
      return () => {}
    },
    [key, store]
  )
  const read = useCallback(() => (key === undefined ? undefined : store?.read(key)), [key, store])
  const open = useSyncExternalStore(subscribe, read, read) ?? localOpen
  const write = store?.write
  const setOpen = useCallback(
    (next: boolean) => {
      setLocal({ key, initialOpen, open: next })
      if (key !== undefined && write) {
        write(key, next)
      }
    },
    [initialOpen, key, write]
  )
  return [open, setOpen]
}
