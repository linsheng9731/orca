#!/usr/bin/env node
// Builds Orca Mobile as a standalone browser SPA (Expo Router + React Native Web, no native bridge).
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, extname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as esbuild from 'esbuild'
import { reactNativeSvgWebPlugin } from '../../config/scripts/build/mobile-web-app/react-native-svg-web-plugin.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const mobileDir = resolve(__dirname, '..')
const appDir = join(mobileDir, 'app')
const spaDir = join(mobileDir, 'web-spa')
const shimsDir = join(spaDir, 'shims')
const overridesDir = join(spaDir, 'overrides')
const outDir = join(mobileDir, 'dist-web-spa')

// Bridge-coupled *.web.* modules that MUST fall back to their non-.web standalone implementations
// (or explicit SPA overrides) because their .web.* variants depend on native mobile-web-shell bridge.
const SKIP_BRIDGE_WEB_VARIANT = new Set([
  'src/transport/connection/client-context',
  'src/query/orca-query-provider',
  'src/host-catalog/host-store',
  'src/host-catalog/host-connection-history',
  'src/host-catalog/host-direct-endpoint-persistence',
  'src/host-catalog/host-removal-lifecycle',
  'src/host-credentials/host-device-key-store',
  'src/host-credentials/host-device-token-store',
  'src/host-descriptors/host-app-version-store',
  'src/host-descriptors/host-descriptor-persistence',
  'src/navigation/route-handoff',
  'src/navigation/use-back-claim',
  'src/platform/clipboard/clipboard',
  'src/platform/haptics/haptics',
  'src/platform/media-picking/media-picker',
  'src/platform/external-links/external-link',
  'src/platform/document-viewing/document-opener',
  'src/platform/file-sharing/file-sharer',
  'src/platform/image-actions/image-actions',
  'src/platform/accessibility/accessibility-announcer',
  'src/platform/shell-storage/shell-storage',
  'src/platform/audio-capture/dictation-capture',
  'src/platform/speech/on-device-speech',
  'src/layout/reserved-regions',
  'src/layout/use-fold-split',
  'src/bots/shared-agents/use-shared-agent-views',
  'src/browser/screencast/browser-screencast-request',
  'src/browser/screencast/use-browser-binary-screencast-grant',
  'src/files/preview/documents/use-html-preview-link-grant',
  'src/session/native-chat/visual/use-mobile-native-chat-visual-frame-grant',
  'src/terminal/session/accessory-keys/shell-terminal-key-rail',
  'src/terminal/session/accessory-keys/terminal-in-installed-app',
  'src/terminal/session/streaming/terminal-snapshot-byte-budget',
  'src/worktree/execution-hosts/direct-pairing-installations-read'
])

// Explicit file path overrides for standalone SPA.
const EXPLICIT_OVERRIDES = new Map([
  [join(appDir, '_layout.tsx'), join(overridesDir, 'layout-root.tsx')],
  [join(appDir, '_layout.web.tsx'), join(overridesDir, 'layout-root.tsx')],
  [join(appDir, 'pair-scan.tsx'), join(spaDir, 'screens', 'pair-scan.tsx')],
  [
    join(mobileDir, 'src', 'mobile-web-shell', 'routing', 'page-owns-host-area.ts'),
    join(overridesDir, 'page-owns-host-area.ts')
  ],
  [
    join(mobileDir, 'src', 'mobile-web-shell', 'routing', 'page-owns-host-area.web.ts'),
    join(overridesDir, 'page-owns-host-area.ts')
  ],
  [
    join(mobileDir, 'src', 'navigation', 'use-shell-open-target.web.ts'),
    join(overridesDir, 'host-stack-spa-hooks.ts')
  ],
  [
    join(mobileDir, 'src', 'navigation', 'use-reported-page-location.web.ts'),
    join(overridesDir, 'host-stack-spa-hooks.ts')
  ],
  [
    join(mobileDir, 'src', 'transport', 'connection', 'client-context.web.tsx'),
    join(overridesDir, 'page-bridge-client-noop.ts')
  ],
  [
    join(mobileDir, 'src', 'platform', 'keyboard', 'keyboard-occlusion.web.ts'),
    join(overridesDir, 'keyboard-occlusion.ts')
  ]
])

// Collect all route files under mobile/app for Expo Router's RequireContext.
async function collectRoutes(dir, prefix = '.') {
  const entries = await readdir(dir, { withFileTypes: true })
  const byRouteKey = new Map()

  for (const entry of entries) {
    if (entry.name.startsWith('+') || entry.name.includes('.test.')) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      const nested = await collectRoutes(full, `${prefix}/${entry.name}`)
      for (const [k, v] of nested) byRouteKey.set(k, v)
      continue
    }
    const ext = extname(entry.name)
    if (!['.tsx', '.ts', '.jsx', '.js'].includes(ext)) continue
    const isWeb = entry.name.endsWith(`.web${ext}`)
    const baseName = isWeb
      ? entry.name.slice(0, -`.web${ext}`.length)
      : entry.name.slice(0, -ext.length)
    const key = `${prefix}/${baseName}${ext}`

    // Root _layout uses standalone SPA override; app/h/[hostId]/*.web.tsx render screens directly without native WebView shell.
    if (key === './_layout.tsx') {
      byRouteKey.set(key, join(overridesDir, 'layout-root.tsx'))
      continue
    }
    if (key === './pair-scan.tsx') {
      byRouteKey.set(key, join(spaDir, 'screens', 'pair-scan.tsx'))
      continue
    }
    // Standalone browser SPA renders EditHostScreen directly (mobile-web-shell's edit.web.tsx defers to native).
    if (key === './h/[hostId]/edit.tsx') {
      byRouteKey.set(key, join(appDir, 'h', '[hostId]', 'edit.tsx'))
      continue
    }
    if (isWeb) {
      byRouteKey.set(key, full)
    } else if (!byRouteKey.has(key)) {
      byRouteKey.set(key, full)
    }
  }
  // Alias /settings/appearance to /appearance-settings for direct deep links on standalone web.
  const appearanceRoute = byRouteKey.get('./appearance-settings.tsx')
  if (appearanceRoute && !byRouteKey.has('./settings/appearance.tsx')) {
    byRouteKey.set('./settings/appearance.tsx', appearanceRoute)
  }
  return byRouteKey
}

function generateRouteManifestSource(routeMap) {
  const entries = Array.from(routeMap.entries()).sort(([a], [b]) => a.localeCompare(b))
  const imports = entries
    .map(([, filePath], idx) => `import * as r${idx} from ${JSON.stringify(filePath)};`)
    .join('\n')
  const mapEntries = entries.map(([key], idx) => `  ${JSON.stringify(key)}: r${idx}`).join(',\n')

  return `${imports}
const ROUTES = {
${mapEntries}
};
const routeContext = Object.assign(
  (id) => {
    if (!(id in ROUTES)) throw new Error('[orca-web-spa] unknown route: ' + id);
    return ROUTES[id];
  },
  {
    keys: () => Object.keys(ROUTES),
    resolve: (id) => id,
    id: 'orca-web-spa-routes'
  }
);
export default routeContext;
`
}

const lucideBarrelPlugin = {
  name: 'orca-lucide-barrel-provider',
  setup(build) {
    build.onLoad({ filter: /lucide-react-native[\\/].*[\\/]context\.mjs$/ }, async (args) => ({
      contents: `${await readFile(args.path, 'utf8')}\nexport const LucideProvider = ({ children }) => children;\n`,
      loader: 'js'
    }))
  }
}

const spaResolverPlugin = {
  name: 'orca-web-spa-resolver',
  setup(build) {
    // 1. Intercept local native modules under mobile/modules/orca-*
    build.onResolve({ filter: /modules[\\/]orca-/ }, () => ({
      path: join(shimsDir, 'expo-misc-noop.ts')
    }))

    // 2. Intercept relative imports to check explicit overrides and SKIP_BRIDGE_WEB_VARIANT
    build.onResolve({ filter: /^\./ }, (args) => {
      if (args.pluginData === 'spa-resolved') return undefined
      if (args.importer && args.importer.startsWith(overridesDir)) return undefined
      const base = resolve(args.resolveDir, args.path)
      if (!base.startsWith(mobileDir)) return undefined

      // Strip trailing extension if present
      const stripped = base.replace(/\.(web\.)?(tsx?|jsx?|mjs|cjs)$/, '')
      const rel = relative(mobileDir, stripped).replace(/\\/g, '/')

      if (EXPLICIT_OVERRIDES.has(base)) {
        return { path: EXPLICIT_OVERRIDES.get(base) }
      }
      for (const ext of ['.tsx', '.ts', '.web.tsx', '.web.ts']) {
        if (EXPLICIT_OVERRIDES.has(stripped + ext)) {
          return { path: EXPLICIT_OVERRIDES.get(stripped + ext) }
        }
      }

      if (SKIP_BRIDGE_WEB_VARIANT.has(rel)) {
        for (const ext of ['.tsx', '.ts', '.jsx', '.js']) {
          const candidate = stripped + ext
          if (existsSync(candidate)) {
            return { path: candidate }
          }
        }
      }
      return undefined
    })

    // 3. Exact bare package redirects (esbuild alias does prefix matching, breaking subpaths)
    build.onResolve({ filter: /^react-native-reanimated$/ }, () => ({
      path: join(shimsDir, 'reanimated-spa.mjs')
    }))
    build.onResolve({ filter: /^react-native-gesture-handler$/ }, () => ({
      path: join(mobileDir, 'web-entry', 'gesture-handler-page.mjs')
    }))

    // 4. expo-modules-core/build/ts-declarations/global.js has type-only imports compiled as runtime imports
    build.onLoad(
      { filter: /expo-modules-core[\\/]build[\\/]ts-declarations[\\/]global\.js$/ },
      () => ({
        contents: 'export {};\n',
        loader: 'js'
      })
    )
  }
}

function buildHtml(entryFile) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>Orca Web</title>
    <style>
      :root {
        --orca-bg: #111111;
        --orca-surface: #18181b;
        --orca-raised: #202024;
        --orca-hover: rgba(255, 255, 255, 0.08);
        --orca-border: rgba(255, 255, 255, 0.12);
        --orca-ring: #3b82f6;
        --orca-text: #f4f4f5;
        --orca-text-muted: #a1a1aa;
        --orca-scrollbar: rgba(255, 255, 255, 0.18);
        --orca-scrollbar-hover: rgba(255, 255, 255, 0.34);
      }
      html, body, #root {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        overflow: hidden;
        background-color: var(--orca-bg);
        color: var(--orca-text);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        -webkit-font-smoothing: antialiased;
      }
      #root {
        display: flex;
        flex-direction: column;
      }
      * {
        box-sizing: border-box;
        scrollbar-width: thin;
        scrollbar-color: var(--orca-scrollbar) transparent;
      }
      *::-webkit-scrollbar {
        width: 7px;
        height: 7px;
      }
      *::-webkit-scrollbar-track {
        background: transparent;
      }
      *::-webkit-scrollbar-thumb {
        background-color: var(--orca-scrollbar);
        border-radius: 999px;
      }
      *::-webkit-scrollbar-thumb:hover {
        background-color: var(--orca-scrollbar-hover);
      }
      [data-orca-show-scrollbar="true"],
      [data-orca-show-scrollbar="true"] > div {
        scrollbar-width: auto !important;
        scrollbar-color: auto !important;
        overflow-x: scroll !important;
      }
      [data-orca-show-scrollbar="true"]::-webkit-scrollbar,
      [data-orca-show-scrollbar="true"] > div::-webkit-scrollbar {
        display: block !important;
        -webkit-appearance: none !important;
        width: 7px !important;
        height: 7px !important;
      }
      [data-orca-show-scrollbar="true"]::-webkit-scrollbar-track,
      [data-orca-show-scrollbar="true"] > div::-webkit-scrollbar-track {
        background: transparent !important;
      }
      [data-orca-show-scrollbar="true"]::-webkit-scrollbar-thumb,
      [data-orca-show-scrollbar="true"] > div::-webkit-scrollbar-thumb {
        background-color: var(--orca-scrollbar) !important;
        border-radius: 999px !important;
      }
      [role="button"]:not([aria-disabled="true"]),
      [role="tab"]:not([aria-disabled="true"]),
      [role="menuitem"]:not([aria-disabled="true"]),
      [role="radio"]:not([aria-disabled="true"]),
      [role="checkbox"]:not([aria-disabled="true"]),
      [role="switch"]:not([aria-disabled="true"]),
      a[href] {
        cursor: pointer;
        transition: background-color 120ms ease, border-color 120ms ease, opacity 120ms ease;
      }
      [role="separator"][aria-orientation="vertical"] {
        cursor: col-resize;
      }
      [role="button"]:focus-visible,
      [role="tab"]:focus-visible,
      [role="menuitem"]:focus-visible,
      [role="radio"]:focus-visible,
      [role="checkbox"]:focus-visible,
      [role="switch"]:focus-visible,
      [role="separator"]:focus-visible,
      a[href]:focus-visible,
      button:focus-visible {
        outline: 2px solid var(--orca-ring);
        outline-offset: 2px;
      }
      [data-orca-field-focus="true"] {
        box-shadow: 0 0 0 2px var(--orca-ring);
      }
      input, textarea, [data-orca-selectable="true"], [data-orca-selectable="true"] * {
        user-select: text;
        -webkit-user-select: text;
      }
      @media (hover: hover) and (pointer: fine) {
        [data-orca-hover="row"]:not([aria-disabled="true"]):hover,
        [role="menuitem"]:not([aria-disabled="true"]):hover {
          background-color: var(--orca-hover) !important;
        }
        [data-orca-hover="button"]:not([aria-disabled="true"]):hover {
          filter: brightness(1.08);
        }
      }
    </style>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/${entryFile}"></script>
  </body>
</html>
`
}

export async function buildWebSpa() {
  const start = Date.now()
  await rm(outDir, { recursive: true, force: true })
  await mkdir(outDir, { recursive: true })

  const routeMap = await collectRoutes(appDir)
  const manifestSource = generateRouteManifestSource(routeMap)
  const routeManifestPlugin = {
    name: 'orca-spa-route-manifest',
    setup(build) {
      build.onLoad({ filter: /web-spa[\\/]route-manifest(\.ts)?$/ }, () => ({
        contents: manifestSource,
        loader: 'js',
        resolveDir: mobileDir
      }))
    }
  }

  const bannerJs = [
    'globalThis.process ??= { env: { NODE_ENV: "production" } };',
    'globalThis.process.env ??= { NODE_ENV: "production" };',
    'globalThis.__DEV__ = false;',
    'globalThis.__zod_globalConfig = { jitless: true };'
  ].join('\n')

  const result = await esbuild.build({
    entryPoints: [join(spaDir, 'index.tsx')],
    bundle: true,
    format: 'esm',
    splitting: false,
    platform: 'browser',
    target: ['es2022'],
    outdir: outDir,
    publicPath: '/',
    entryNames: 'entry',
    assetNames: 'assets/[name]-[hash]',
    sourcemap: true,
    minify: false,
    jsx: 'automatic',
    resolveExtensions: [
      '.web.tsx',
      '.web.ts',
      '.web.jsx',
      '.web.js',
      '.tsx',
      '.ts',
      '.jsx',
      '.js',
      '.mjs',
      '.cjs',
      '.json'
    ],
    nodePaths: [join(mobileDir, 'node_modules')],
    loader: {
      '.js': 'jsx',
      '.png': 'file',
      '.jpg': 'file',
      '.jpeg': 'file',
      '.gif': 'file',
      '.webp': 'file',
      '.svg': 'file',
      '.ttf': 'file',
      '.otf': 'file',
      '.woff': 'file',
      '.woff2': 'file'
    },
    define: {
      global: 'globalThis',
      __DEV__: 'false',
      'process.env.NODE_ENV': '"production"',
      'process.env.EXPO_OS': '"web"'
    },
    banner: { js: bannerJs },
    alias: {
      'react-native': 'react-native-web',
      zod: join(mobileDir, 'node_modules', 'zod'),
      'expo-secure-store': join(shimsDir, 'expo-secure-store.ts'),
      'expo-clipboard': join(shimsDir, 'expo-clipboard.ts'),
      'expo-haptics': join(shimsDir, 'expo-haptics.ts'),
      'expo-network': join(shimsDir, 'expo-network.ts'),
      'expo-notifications': join(shimsDir, 'expo-notifications.ts'),
      'expo-crypto': join(shimsDir, 'expo-crypto.ts'),
      'expo-file-system': join(shimsDir, 'expo-file-system.ts'),
      'expo-document-picker': join(shimsDir, 'expo-document-picker.ts'),
      'expo-image-picker': join(shimsDir, 'expo-image-picker.ts'),
      'expo-constants': join(shimsDir, 'expo-constants.ts'),
      'expo-localization': join(shimsDir, 'expo-localization.ts'),
      'expo-camera': join(shimsDir, 'expo-misc-noop.ts'),
      'expo-task-manager': join(shimsDir, 'expo-misc-noop.ts'),
      'expo-keep-awake': join(shimsDir, 'expo-misc-noop.ts'),
      'expo-splash-screen': join(shimsDir, 'expo-misc-noop.ts'),
      'expo-status-bar': join(shimsDir, 'expo-misc-noop.ts'),
      'react-native-webview': join(shimsDir, 'expo-misc-noop.ts')
    },
    plugins: [routeManifestPlugin, lucideBarrelPlugin, reactNativeSvgWebPlugin, spaResolverPlugin],
    logLevel: 'info'
  })

  await writeFile(join(outDir, 'index.html'), buildHtml('entry.js'), 'utf8')
  const elapsed = ((Date.now() - start) / 1000).toFixed(2)
  console.log(`[orca-web-spa] Built ${routeMap.size} routes to ${outDir} in ${elapsed}s`)
  return result
}

if (import.meta.url === `file://${process.argv[1]}`) {
  buildWebSpa().catch((err) => {
    console.error('[orca-web-spa] Build failed:', err)
    process.exit(1)
  })
}
