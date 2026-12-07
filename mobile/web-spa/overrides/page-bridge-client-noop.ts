// Standalone browser SPA shim for `src/transport/connection/client-context.web.tsx`.
// Plain `.ts` files that directly import `usePageBridgeClient` (such as
// `use-session-route-request.ts` and `use-mobile-session-stored-chat-tab.ts`)
// receive a safe no-op bridge client while RPC goes through the native
// `RpcClientProvider` (`client-context.tsx`) over browser WebSocket.
// @ts-expect-error -- explicit .tsx suffix bypasses .web.tsx resolution in esbuild
export * from '../../src/transport/connection/client-context.tsx'

const NOOP_UNSUB = () => {}

const STANDALONE_PAGE_BRIDGE_CLIENT = {
  getShellSession: () => null,
  clearRouteParam: () => {},
  onRouteUpdate: () => NOOP_UNSUB,
  onShellSessionChange: () => NOOP_UNSUB,
  notify: () => {},
  invoke: async () => undefined
}

export function usePageBridgeClient() {
  return STANDALONE_PAGE_BRIDGE_CLIENT as never
}

export function usePageBridgeClientIfPresent() {
  return null
}
