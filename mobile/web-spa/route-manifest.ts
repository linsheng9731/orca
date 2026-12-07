import type { RequireContext } from 'expo-router/build/types'

// Replaced at build time by scripts/build-web-spa.mjs with the full app/ route manifest.
const routeContext: RequireContext = Object.assign(
  (id: string): never => {
    throw new Error(`[orca-web-spa] route manifest was not generated: ${id}`)
  },
  {
    keys: (): string[] => [],
    resolve: (id: string): string => {
      throw new Error(`[orca-web-spa] route manifest was not generated: ${id}`)
    },
    id: 'orca-web-spa-routes'
  }
)

export default routeContext
