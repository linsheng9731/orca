#!/usr/bin/env node
// Local HTTP + WebSocket reverse-proxy server for Orca Mobile Standalone Web SPA.
import http from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocketServer, WebSocket } from 'ws'
import { buildWebSpa } from './build-web-spa.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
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

async function main() {
  if (!existsSync(join(distDir, 'index.html')) || process.argv.includes('--rebuild')) {
    await buildWebSpa()
  }

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
    if (reqUrl.pathname === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, wsTarget: WS_TARGET }))
      return
    }

    const safeRel = reqUrl.pathname.replace(/^\/+/, '').replace(/\.\.+/g, '')
    let filePath = join(distDir, safeRel || 'index.html')
    try {
      const info = await stat(filePath)
      if (info.isDirectory()) filePath = join(filePath, 'index.html')
    } catch {
      // SPA history fallback
      filePath = join(distDir, 'index.html')
    }

    try {
      const body = await readFile(filePath)
      const mime = MIME[extname(filePath).toLowerCase()] || 'application/octet-stream'
      res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-cache' })
      res.end(body)
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain' })
      res.end(`Failed to read ${filePath}: ${err instanceof Error ? err.message : String(err)}`)
    }
  })

  // Same-origin WebSocket reverse proxy: /ws -> ORCA_WS_TARGET
  const wss = new WebSocketServer({ noServer: true })
  server.on('upgrade', (req, socket, head) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
    if (reqUrl.pathname !== '/ws' && !reqUrl.pathname.startsWith('/ws/')) {
      socket.destroy()
      return
    }
    wss.handleUpgrade(req, socket, head, (clientWs) => {
      const upstream = new WebSocket(WS_TARGET)
      const pending = []

      upstream.on('open', () => {
        for (const msg of pending) upstream.send(msg.data, { binary: msg.isBinary })
        pending.length = 0
      })

      clientWs.on('message', (data, isBinary) => {
        if (upstream.readyState === WebSocket.OPEN) {
          upstream.send(data, { binary: isBinary })
        } else {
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
