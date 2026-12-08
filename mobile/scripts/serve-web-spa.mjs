#!/usr/bin/env node
// Local HTTP + WebSocket reverse-proxy server for Orca Mobile Standalone Web SPA.
import http from 'node:http'
import { createHash } from 'node:crypto'
import { promisify } from 'node:util'
import { brotliCompress, constants as zlibConstants, gzip } from 'node:zlib'
import { readdir, readFile, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { WebSocketServer, WebSocket } from 'ws'
import { buildWebSpa } from './build-web-spa.mjs'

const brotliAsync = promisify(brotliCompress)
const gzipAsync = promisify(gzip)

const __dirname = import.meta.dirname
const mobileDir = resolve(__dirname, '..')
const distDir = join(mobileDir, 'dist-web-spa')

const PORT = Number(process.env.PORT || 8787)
const HOST = process.env.HOST || '0.0.0.0'
const WS_TARGET = process.env.ORCA_WS_TARGET || 'ws://127.0.0.1:6768'

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
}

const COMPRESSIBLE_EXTS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.map', '.svg'])
const COMPRESS_MIN_BYTES = 512
const MAX_PENDING_WS_FRAMES = 512

// In-memory cache of pre-compressed static files; entries revalidate automatically on rebuild (mtime change).
const fileCache = new Map()

function isHashedImmutablePath(filePath) {
  const rel = filePath.startsWith(distDir) ? filePath.slice(distDir.length).replace(/\\/g, '/') : ''
  return /^\/(entry-[A-Za-z0-9_-]+\.js|chunks\/|assets\/)/.test(rel)
}

async function loadCachedAsset(filePath) {
  const info = await stat(filePath)
  const existing = fileCache.get(filePath)
  if (existing && existing.mtimeMs === info.mtimeMs && existing.size === info.size) {
    return existing
  }

  const raw = await readFile(filePath)
  const ext = extname(filePath).toLowerCase()
  const mime = MIME[ext] || 'application/octet-stream'
  const etag = `"${createHash('sha256').update(raw).digest('base64url').slice(0, 16)}"`
  const immutable = isHashedImmutablePath(filePath)

  let br = null
  let gz = null
  if (COMPRESSIBLE_EXTS.has(ext) && raw.length >= COMPRESS_MIN_BYTES) {
    ;[br, gz] = await Promise.all([
      brotliAsync(raw, {
        params: {
          [zlibConstants.BROTLI_PARAM_QUALITY]: 5,
          [zlibConstants.BROTLI_PARAM_MODE]: zlibConstants.BROTLI_MODE_TEXT
        }
      }),
      gzipAsync(raw, { level: 6 })
    ])
  }

  const entry = {
    mtimeMs: info.mtimeMs,
    size: info.size,
    mime,
    etag,
    immutable,
    raw,
    br,
    gz
  }
  fileCache.set(filePath, entry)
  return entry
}

async function prewarmStartupAssets() {
  try {
    const indexPath = join(distDir, 'index.html')
    const indexEntry = await loadCachedAsset(indexPath)
    const html = indexEntry.raw.toString('utf8')
    const urls = [...html.matchAll(/href="\/([^"]+\.js)"|src="\/([^"]+\.js)"/g)]
      .map((m) => m[1] || m[2])
      .filter(Boolean)
    const chunksDir = join(distDir, 'chunks')
    try {
      const chunkFiles = await readdir(chunksDir)
      for (const name of chunkFiles) {
        if (name.endsWith('.js')) {
          urls.push(`chunks/${name}`)
        }
      }
    } catch {
      // Ignore missing chunks directory.
    }
    const unique = [...new Set(urls)]
    await Promise.all(unique.map((rel) => loadCachedAsset(join(distDir, rel)).catch(() => null)))
  } catch {
    // Non-fatal; files compress lazily on first hit.
  }
}

function pickEncoding(req, entry) {
  const accept = String(req.headers['accept-encoding'] || '')
  if (entry.br && /\bbr\b/i.test(accept)) {
    return { encoding: 'br', body: entry.br }
  }
  if (entry.gz && /\bgzip\b/i.test(accept)) {
    return { encoding: 'gzip', body: entry.gz }
  }
  return { encoding: null, body: entry.raw }
}

async function main() {
  if (!existsSync(join(distDir, 'index.html')) || process.argv.includes('--rebuild')) {
    await buildWebSpa()
  }

  await prewarmStartupAssets()

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
    if (reqUrl.pathname === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify({ ok: true, wsTarget: WS_TARGET }))
      return
    }

    const safeRel = reqUrl.pathname.replace(/^\/+/, '').replace(/\.\.+/g, '')
    let filePath = join(distDir, safeRel || 'index.html')
    try {
      const info = await stat(filePath)
      if (info.isDirectory()) {
        filePath = join(filePath, 'index.html')
      }
    } catch {
      // SPA history fallback (avoid serving HTML for missing hashed JS/asset files)
      if (safeRel.startsWith('chunks/') || safeRel.startsWith('assets/')) {
        res.writeHead(404, { 'Content-Type': 'text/plain' })
        res.end('Not found')
        return
      }
      filePath = join(distDir, 'index.html')
    }

    try {
      const entry = await loadCachedAsset(filePath)
      const cacheControl = entry.immutable ? 'public, max-age=31536000, immutable' : 'no-cache'

      if (req.headers['if-none-match'] === entry.etag) {
        res.writeHead(304, {
          ETag: entry.etag,
          'Cache-Control': cacheControl,
          Vary: 'Accept-Encoding'
        })
        res.end()
        return
      }

      const { encoding, body } = pickEncoding(req, entry)
      const headers = {
        'Content-Type': entry.mime,
        'Content-Length': String(body.length),
        'Cache-Control': cacheControl,
        ETag: entry.etag,
        Vary: 'Accept-Encoding'
      }
      if (encoding) {
        headers['Content-Encoding'] = encoding
      }

      res.writeHead(200, headers)
      if (req.method === 'HEAD') {
        res.end()
      } else {
        res.end(body)
      }
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain' })
      res.end(`Failed to read ${filePath}: ${err instanceof Error ? err.message : String(err)}`)
    }
  })

  // Same-origin WebSocket reverse proxy: /ws -> ORCA_WS_TARGET
  // perMessageDeflate compresses large transcript snapshots over WAN/mobile links.
  const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: {
      threshold: 1024
    }
  })

  server.on('upgrade', (req, socket, head) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
    if (reqUrl.pathname !== '/ws' && !reqUrl.pathname.startsWith('/ws/')) {
      socket.destroy()
      return
    }
    socket.setNoDelay(true)
    wss.handleUpgrade(req, socket, head, (clientWs) => {
      const upstream = new WebSocket(WS_TARGET)
      const pending = []

      upstream.on('open', () => {
        upstream._socket?.setNoDelay?.(true)
        for (const msg of pending) {
          upstream.send(msg.data, { binary: msg.isBinary })
        }
        pending.length = 0
      })

      clientWs.on('message', (data, isBinary) => {
        if (upstream.readyState === WebSocket.OPEN) {
          upstream.send(data, { binary: isBinary })
        } else if (pending.length < MAX_PENDING_WS_FRAMES) {
          pending.push({ data, isBinary })
        }
      })

      upstream.on('message', (data, isBinary) => {
        if (clientWs.readyState === WebSocket.OPEN) {
          clientWs.send(data, { binary: isBinary })
        }
      })

      const sanitizeCloseCode = (code) => {
        if (typeof code !== 'number') return 1000
        if (code === 1000 || (code >= 3000 && code <= 4999)) return code
        return 1000
      }

      const closeBoth = (code, reason) => {
        const safeCode = sanitizeCloseCode(code)
        try {
          if (clientWs.readyState === WebSocket.OPEN) clientWs.close(safeCode, reason)
          else if (clientWs.readyState === WebSocket.CONNECTING) clientWs.terminate()
        } catch {
          clientWs.terminate()
        }
        try {
          if (upstream.readyState === WebSocket.OPEN) upstream.close(safeCode, reason)
          else if (upstream.readyState === WebSocket.CONNECTING) upstream.terminate()
        } catch {
          upstream.terminate()
        }
      }
      clientWs.on('close', (code) => closeBoth(code))
      upstream.on('close', (code) => closeBoth(code))
      upstream.on('error', () => closeBoth(1011, 'Upstream error'))
      clientWs.on('error', () => closeBoth(1011, 'Client error'))
    })
  })

  server.listen(PORT, HOST, () => {
    console.log(`[orca-web-spa] Serving http://127.0.0.1:${PORT} (WS proxy /ws -> ${WS_TARGET})`)
  })
}

main().catch((err) => {
  console.error('[orca-web-spa] Server failed:', err)
  process.exit(1)
})
