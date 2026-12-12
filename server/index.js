// Madrasti API + web app server.
//   POST /api/login              { username, password } -> { token, user }
//   POST /api/logout             end this session
//   GET  /api/me                 { user }
//   POST /api/password           { current, next } change my password
//   GET  /api/accounts           administration: the four profile accounts
//   POST /api/accounts/password  administration: { role, password } set a temporary password
//   GET  /api/state              { version, state }
//   POST /api/actions            { action, ctx: { k } } -> { version, state }
//   GET  /api/events             Server-Sent Events: "version" after every change (no data)
//   GET  /api/school             public: the school's name and city (sign-in screen)
//   GET  /api/health             liveness and storage check
// Everything else serves the built web app (app/dist) with an SPA fallback.
import http from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { join, extname, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createStore } from './store.js'
import { hashPassword, verifyPassword, dummyHash, newToken, tokenHash, randomPassword, SESSION_DAYS } from './auth.js'
import { apply, ActionError } from '../shared/reducer.js'
import { usernames, MIN_PASSWORD, DEFAULT_SCHOOL } from '../shared/constants.js'

const PORT = Number(process.env.PORT) || 3000
const DIST = fileURLToPath(new URL('../app/dist/', import.meta.url))
const MAX_BODY = 32 * 1024
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.ico': 'image/x-icon'
}

const store = await createStore()

// Developer login "admin" / "admin", acting as the administration. On only when
// DEV_LOGIN=1, or by default when running locally without a database.
const DEV_LOGIN = process.env.DEV_LOGIN ? process.env.DEV_LOGIN === '1' : !process.env.DATABASE_URL
if (DEV_LOGIN) console.warn('DEV_LOGIN is on: "admin" / "admin" signs in as the administration. Remove DEV_LOGIN to turn it off.')
else await store.deleteDevSessions() // turning it off also ends existing developer sessions
const devUser = { role: 3, username: 'admin', name: 'Développeur', mustChange: false, dev: true }
const clients = new Set()
let queue = Promise.resolve() // serialize state writes within this instance

// First start: give the administration account a password so someone can
// sign in and activate the other profiles. ADMIN_PASSWORD wins if set.
{
  const admin = await store.user(3)
  if (!admin.hash) {
    const fromEnv = process.env.ADMIN_PASSWORD || ''
    const usable = fromEnv.length >= MIN_PASSWORD
    const password = usable ? fromEnv : randomPassword()
    await store.setPassword(3, await hashPassword(password), !usable)
    console.log(usable
      ? `Administration account "${usernames[3]}" initialised from ADMIN_PASSWORD.`
      : `Administration account "${usernames[3]}" initial password: ${password} (must be changed at first sign-in)`)
  }
}

// Fixed-window rate limits.
function limiter (max, windowMs) {
  const hits = new Map()
  setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.reset < now) hits.delete(k) }, windowMs).unref()
  return key => {
    const now = Date.now(), h = hits.get(key)
    if (!h || h.reset < now) { hits.set(key, { n: 1, reset: now + windowMs }); return false }
    return ++h.n > max
  }
}
const writeLimit = limiter(120, 60_000)
const loginIpLimit = limiter(30, 15 * 60_000)
const loginUserLimit = limiter(10, 15 * 60_000)

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, authorization',
  'access-control-max-age': '86400'
}
const security = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY' }

function send (res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cors, ...security, ...headers })
  res.end(JSON.stringify(body))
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

const publicUser = (u, dev = false) => dev ? devUser : { role: u.role, username: u.username, name: u.name, mustChange: !!u.must_change }

// Resolve the signed-in account from "Authorization: Bearer <token>".
async function authenticate (req, { allowMustChange = false } = {}) {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1]
  const session = token && await store.session(tokenHash(token))
  if (!session) throw new ActionError('Session expirée. Veuillez vous reconnecter.', 401)
  const user = await store.user(session.role)
  if (user.must_change && !allowMustChange && !session.dev) throw new ActionError('Choisissez un nouveau mot de passe pour continuer.', 403)
  return { user, hash: tokenHash(token), dev: !!session.dev }
}

function checkPassword (password) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) throw new ActionError(`Le mot de passe doit contenir au moins ${MIN_PASSWORD} caractères.`)
  if (password.length > 128) throw new ActionError('Mot de passe trop long.')
  return password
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
  const immutable = file.startsWith(join(DIST, 'assets'))
  res.writeHead(200, {
    'content-type': TYPES[extname(file)] || 'application/octet-stream',
    'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    ...security
  })
  res.end(req.method === 'HEAD' ? undefined : await readFile(file))
}

const routes = {
  'GET /api/health': async () => { await store.ping(); return { ok: true, storage: store.kind } },

  'GET /api/school': async () => {
    const { name, city } = (await store.read()).state.school || DEFAULT_SCHOOL
    return { name, city }
  },

  'POST /api/login': async (req, ip) => {
    const { username, password } = await readBody(req)
    const name = String(username || '').trim().toLowerCase().slice(0, 60)
    if (loginIpLimit(ip) || loginUserLimit(name)) throw new ActionError('Trop de tentatives. Réessayez dans quelques minutes.', 429)
    if (DEV_LOGIN && name === 'admin' && password === 'admin') {
      const token = newToken()
      await store.createSession(tokenHash(token), 3, Date.now() + SESSION_DAYS * 864e5, true)
      return { token, user: devUser }
    }
    const user = name && await store.userByName(name)
    const ok = await verifyPassword(String(password || ''), user?.hash || dummyHash)
    if (!user?.hash || !ok) throw new ActionError('Identifiant ou mot de passe incorrect.', 401)
    const token = newToken()
    await store.createSession(tokenHash(token), user.role, Date.now() + SESSION_DAYS * 864e5)
    return { token, user: publicUser(user) }
  },

  'POST /api/logout': async req => {
    const { hash } = await authenticate(req, { allowMustChange: true })
    await store.deleteSession(hash)
    return { ok: true }
  },

  'GET /api/me': async req => { const { user, dev } = await authenticate(req, { allowMustChange: true }); return { user: publicUser(user, dev) } },

  'POST /api/password': async req => {
    const { user, hash, dev } = await authenticate(req, { allowMustChange: true })
    if (dev) throw new ActionError('Le compte développeur a un mot de passe fixe.', 403)
    const { current, next } = await readBody(req)
    if (!await verifyPassword(String(current || ''), user.hash)) throw new ActionError('Mot de passe actuel incorrect.', 400)
    if (checkPassword(next) === current) throw new ActionError('Choisissez un mot de passe différent de l’actuel.')
    await store.setPassword(user.role, await hashPassword(next), false)
    await store.deleteSessionsFor(user.role, hash) // sign out other devices
    return { user: publicUser({ ...user, must_change: false }) }
  },

  'GET /api/accounts': async req => {
    const { user } = await authenticate(req)
    if (user.role !== 3) throw new ActionError('Réservé à l’administration.', 403)
    return { accounts: (await store.users()).map(u => ({ ...publicUser(u), active: !!u.hash })) }
  },

  'POST /api/accounts/password': async req => {
    const { user } = await authenticate(req)
    if (user.role !== 3) throw new ActionError('Réservé à l’administration.', 403)
    const { role, password } = await readBody(req)
    if (![0, 1, 2].includes(role)) throw new ActionError('Compte invalide.')
    await store.setPassword(role, await hashPassword(checkPassword(password)), true)
    await store.deleteSessionsFor(role)
    return { ok: true }
  },

  'GET /api/state': async req => { await authenticate(req); return store.read() },

  'POST /api/actions': async (req, ip) => {
    if (writeLimit(ip)) throw new ActionError('Trop de requêtes, réessayez dans une minute.', 429)
    const { user } = await authenticate(req)
    const { action, ctx } = await readBody(req)
    // The profile always comes from the session, never from the client.
    const run = queue.then(() => store.update(state => apply(state, action, { r: user.role, k: ctx?.k ?? 0 })))
    queue = run.catch(() => {})
    try {
      const doc = await run
      broadcast(doc.version)
      return doc
    } catch (e) {
      if (e instanceof ActionError) { e.body = { error: e.message, ...(await store.read()) } }
      throw e
    }
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://local')
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim()
  try {
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end() }
    const route = routes[`${req.method} ${url.pathname}`]
    if (route) return send(res, 200, await route(req, ip))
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
    if (e instanceof ActionError) return send(res, e.status, e.body || { error: e.message })
    console.error(e)
    return send(res, 500, { error: 'Erreur du serveur.' })
  }
})

server.listen(PORT, () => console.log(`Madrasti listening on :${PORT} (storage: ${store.kind})`))
const stop = () => { for (const c of clients) c.end(); server.close(() => process.exit(0)) }
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
