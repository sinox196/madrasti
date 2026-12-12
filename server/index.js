// Madrasti API + web app server.
//   POST /api/login              { username, password } -> { token, user }
//   POST /api/logout             end this session
//   GET  /api/me                 { user }
//   POST /api/password           { current, next } change my password
//   GET  /api/accounts           administration: sign-in status of every account
//   POST /api/accounts           administration: create an account { role, name, username, password, links… }
//   POST /api/accounts/update    administration: { id, name, links… }
//   POST /api/accounts/password  administration: { id, password } set a temporary password
//   POST /api/accounts/delete    administration: { id }
//   GET  /api/state              { version, state }
//   POST /api/actions            { action } -> { version, state }
//   GET  /api/events             Server-Sent Events: "version" after every change (no data)
//   GET  /api/school             public: the school's name and city (sign-in screen)
//   GET  /api/health             liveness and storage check
// Everything else serves the built web app (app/dist) with an SPA fallback.
import http from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { join, extname, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import { createStore } from './store.js'
import { hashPassword, verifyPassword, dummyHash, newToken, tokenHash, randomPassword, SESSION_DAYS } from './auth.js'
import { apply, ActionError, SERVER_ONLY } from '../shared/reducer.js'
import { findUser, DEV_ID, DEV_USER } from '../shared/model.js'
import { MIN_PASSWORD, DEFAULT_SCHOOL } from '../shared/constants.js'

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
let queue = Promise.resolve() // serialize state writes within this instance

// Run a state change (serialized) and tell every device about it.
async function change (uid, action) {
  const run = queue.then(() => store.update(state => apply(state, action, { uid })))
  queue = run.catch(() => {})
  const doc = await run
  for (const res of clients) res.write(`event: version\ndata: ${doc.version}\n\n`)
  return doc
}

// Developer login "admin" / "admin", acting as the administration. On only when
// DEV_LOGIN=1, or by default when running locally without a database.
const DEV_LOGIN = process.env.DEV_LOGIN ? process.env.DEV_LOGIN === '1' : !process.env.DATABASE_URL
if (DEV_LOGIN) console.warn('DEV_LOGIN is on: "admin" / "admin" signs in as the administration. Remove DEV_LOGIN to turn it off.')
else await store.deleteDevSessions() // turning it off also ends existing developer sessions

// Without the developer login, make sure someone can administer the school.
if (!DEV_LOGIN && !(await store.read()).state.users.some(u => u.role === 3)) {
  const fromEnv = process.env.ADMIN_PASSWORD || ''
  const usable = fromEnv.length >= MIN_PASSWORD
  const password = usable ? fromEnv : randomPassword()
  const id = randomBytes(12).toString('hex')
  await change(DEV_ID, { type: 'addUser', id, role: 3, name: 'Administration', username: 'directeur' })
  await store.createCred({ id, username: 'directeur', hash: await hashPassword(password), must_change: !usable })
  console.log(usable
    ? 'Administration account "directeur" created from ADMIN_PASSWORD.'
    : `Administration account "directeur" created, initial password: ${password} (must be changed at first sign-in)`)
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
const writeLimit = limiter(240, 60_000)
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

const publicUser = (u, mustChange = false) => ({ id: u.id, role: u.role, name: u.name, username: u.username, mustChange, dev: !!u.dev })

// Resolve the signed-in account from "Authorization: Bearer <token>".
async function authenticate (req, { allowMustChange = false, admin = false } = {}) {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1]
  const session = token && await store.session(tokenHash(token))
  const expired = () => new ActionError('Session expirée. Veuillez vous reconnecter.', 401)
  if (!session) throw expired()
  let me = DEV_USER, cred = null
  if (!session.dev) {
    cred = await store.cred(session.uid)
    me = cred && findUser((await store.read()).state, session.uid)
    if (!me) throw expired()
    if (cred.must_change && !allowMustChange) throw new ActionError('Choisissez un nouveau mot de passe pour continuer.', 403)
  }
  if (admin && me.role !== 3) throw new ActionError('Réservé à l’administration.', 403)
  return { me, cred, hash: tokenHash(token), dev: !!session.dev }
}

function checkPassword (password) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) throw new ActionError(`Le mot de passe doit contenir au moins ${MIN_PASSWORD} caractères.`)
  if (password.length > 128) throw new ActionError('Mot de passe trop long.')
  return password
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
      await store.createSession(tokenHash(token), DEV_ID, Date.now() + SESSION_DAYS * 864e5, true)
      return { token, user: publicUser(DEV_USER) }
    }
    const cred = name && await store.credByName(name)
    const ok = await verifyPassword(String(password || ''), cred?.hash || dummyHash)
    const me = cred && ok && findUser((await store.read()).state, cred.id)
    if (!me) throw new ActionError('Identifiant ou mot de passe incorrect.', 401)
    const token = newToken()
    await store.createSession(tokenHash(token), me.id, Date.now() + SESSION_DAYS * 864e5)
    return { token, user: publicUser(me, cred.must_change) }
  },

  'POST /api/logout': async req => {
    const { hash } = await authenticate(req, { allowMustChange: true })
    await store.deleteSession(hash)
    return { ok: true }
  },

  'GET /api/me': async req => {
    const { me, cred } = await authenticate(req, { allowMustChange: true })
    return { user: publicUser(me, !!cred?.must_change) }
  },

  'POST /api/password': async req => {
    const { me, cred, hash, dev } = await authenticate(req, { allowMustChange: true })
    if (dev) throw new ActionError('Le compte développeur a un mot de passe fixe.', 403)
    const { current, next } = await readBody(req)
    if (!await verifyPassword(String(current || ''), cred.hash)) throw new ActionError('Mot de passe actuel incorrect.', 400)
    if (checkPassword(next) === current) throw new ActionError('Choisissez un mot de passe différent de l’actuel.')
    await store.setPassword(me.id, await hashPassword(next), false)
    await store.deleteSessionsFor(me.id, hash) // sign out other devices
    return { user: publicUser(me, false) }
  },

  'GET /api/accounts': async req => {
    await authenticate(req, { admin: true })
    return { accounts: (await store.credentials()).map(c => ({ id: c.id, mustChange: c.must_change })) }
  },

  'POST /api/accounts': async req => {
    const { me } = await authenticate(req, { admin: true })
    const body = await readBody(req)
    const username = String(body.username || '').trim().toLowerCase()
    const hash = await hashPassword(checkPassword(body.password))
    if (await store.credByName(username)) throw new ActionError('Cet identifiant est déjà utilisé.', 409)
    const id = randomBytes(12).toString('hex')
    const { role, name, k, i, children, subject, classes } = body
    const doc = await change(me.id, { type: 'addUser', id, role, name, username, k, i, children, subject, classes })
    try {
      await store.createCred({ id, username, hash, must_change: true })
    } catch (e) {
      await change(me.id, { type: 'removeUser', id }).catch(() => {})
      if (e.code === '23505') throw new ActionError('Cet identifiant est déjà utilisé.', 409)
      throw e
    }
    return { ...doc, id }
  },

  'POST /api/accounts/update': async req => {
    const { me } = await authenticate(req, { admin: true })
    const { id, name, k, i, children, subject, classes } = await readBody(req)
    return change(me.id, { type: 'updateUser', id, name, k, i, children, subject, classes })
  },

  'POST /api/accounts/password': async req => {
    const { me } = await authenticate(req, { admin: true })
    const { id, password } = await readBody(req)
    if (id === me.id) throw new ActionError('Changez votre propre mot de passe dans Paramètres → Mot de passe.')
    if (!await store.cred(id)) throw new ActionError('Compte introuvable.', 404)
    await store.setPassword(id, await hashPassword(checkPassword(password)), true)
    await store.deleteSessionsFor(id)
    return { ok: true }
  },

  'POST /api/accounts/delete': async req => {
    const { me } = await authenticate(req, { admin: true })
    const { id } = await readBody(req)
    const doc = await change(me.id, { type: 'removeUser', id })
    await store.removeCred(id)
    return doc
  },

  'GET /api/state': async req => { await authenticate(req); return store.read() },

  'POST /api/actions': async (req, ip) => {
    if (writeLimit(ip)) throw new ActionError('Trop de requêtes, réessayez dans une minute.', 429)
    const { me } = await authenticate(req)
    const { action } = await readBody(req)
    if (SERVER_ONLY.includes(action?.type)) throw new ActionError('Action inconnue.')
    try {
      // The account always comes from the session, never from the client.
      return await change(me.id, action)
    } catch (e) {
      if (e instanceof ActionError) e.body = { error: e.message, ...(await store.read()) }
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
