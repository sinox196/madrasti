// Madrasti API + web app server.
//   GET  /api/health   liveness and storage check
//   GET  /api/state    { version, state }
//   POST /api/actions  { action, ctx: { r, k } } -> { version, state }
//   GET  /api/events   Server-Sent Events: "version" after every change
// Everything else serves the built web app (app/dist) with an SPA fallback.
import http from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { join, extname, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createStore } from './store.js'
import { apply, ActionError } from '../shared/reducer.js'

const PORT = Number(process.env.PORT) || 3000
const DIST = fileURLToPath(new URL('../app/dist/', import.meta.url))
const MAX_BODY = 32 * 1024
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.ico': 'image/x-icon'
}

const store = await createStore()
const clients = new Set()
let queue = Promise.resolve() // serialize writes within this instance

// Tiny fixed-window rate limit per client IP for writes.
const hits = new Map()
setInterval(() => hits.clear(), 60_000).unref()
const limited = ip => { const n = (hits.get(ip) || 0) + 1; hits.set(ip, n); return n > 120 }

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'access-control-max-age': '86400'
}
const security = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY'
}

function send (res, status, body, headers = {}) {
  const json = JSON.stringify(body)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cors, ...security, ...headers })
  res.end(json)
}

function readBody (req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', c => {
      size += c.length
      if (size > MAX_BODY) { reject(new ActionError('Requête trop volumineuse.', 413)); req.destroy() } else chunks.push(c)
    })
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')) } catch { reject(new ActionError('JSON invalide.')) }
    })
    req.on('error', reject)
  })
}

function broadcast (version) {
  for (const res of clients) res.write(`event: version\ndata: ${version}\n\n`)
}

async function serveStatic (req, res, pathname) {
  let file = normalize(join(DIST, decodeURIComponent(pathname)))
  if (!file.startsWith(DIST)) return send(res, 400, { error: 'Bad path' })
  let info = await stat(file).catch(() => null)
  if (!info || info.isDirectory()) { file = join(DIST, 'index.html'); info = await stat(file).catch(() => null) }
  if (!info) return send(res, 404, { error: 'Web app not built. Run npm run build.' })
  const type = TYPES[extname(file)] || 'application/octet-stream'
  const immutable = file.includes(`${DIST}assets`)
  res.writeHead(200, {
    'content-type': type,
    'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    ...security
  })
  res.end(req.method === 'HEAD' ? undefined : await readFile(file))
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://local')
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim()
  try {
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end() }

    if (url.pathname === '/api/health') {
      await store.ping()
      return send(res, 200, { ok: true, storage: store.kind })
    }
    if (url.pathname === '/api/state' && req.method === 'GET') {
      return send(res, 200, await store.read())
    }
    if (url.pathname === '/api/actions' && req.method === 'POST') {
      if (limited(ip)) return send(res, 429, { error: 'Trop de requêtes, réessayez dans une minute.' })
      const { action, ctx } = await readBody(req)
      const run = queue.then(() => store.update(state => apply(state, action, ctx)))
      queue = run.catch(() => {})
      try {
        const doc = await run
        broadcast(doc.version)
        return send(res, 200, doc)
      } catch (e) {
        if (e instanceof ActionError) return send(res, e.status, { error: e.message, ...(await store.read()) })
        throw e
      }
    }
    if (url.pathname === '/api/events' && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no', ...cors })
      const { version } = await store.read()
      res.write(`retry: 5000\nevent: version\ndata: ${version}\n\n`)
      clients.add(res)
      const ping = setInterval(() => res.write(': ping\n\n'), 25_000)
      req.on('close', () => { clearInterval(ping); clients.delete(res) })
      return
    }
    if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'Not found' })
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Method not allowed' })
    return serveStatic(req, res, url.pathname)
  } catch (e) {
    if (e instanceof ActionError) return send(res, e.status, { error: e.message })
    console.error(e)
    return send(res, 500, { error: 'Erreur du serveur.' })
  }
})

server.listen(PORT, () => console.log(`Madrasti listening on :${PORT} (storage: ${store.kind})`))
const stop = () => { for (const c of clients) c.end(); server.close(() => process.exit(0)) }
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
