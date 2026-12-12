// Offline-first sync with the Madrasti API, behind a signed-in session.
// Changes are applied locally at once, queued in an outbox (persisted), then
// replayed against the server, which re-runs the same reducer and answers with
// the authoritative state. Other devices learn about changes through SSE.
import { apply, ActionError } from '../../shared/reducer.js'
import { initial } from '../../shared/initial.js'

const API = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
const CACHE = 'madrasti.cache.v2'
const SESSION = 'madrasti.session.v2'

let session = null // { token, user: { role, username, name, mustChange } }
let confirmed = initial() // last state acknowledged by the server
let version = 0
let outbox = [] // [{ action, ctx }]
let state = confirmed // confirmed + outbox, what the UI shows
let online = navigator.onLine
let flushing = false
let connected = false
let retry
const listeners = new Set()

try { session = JSON.parse(localStorage.getItem(SESSION)) } catch {}
if (session?.token) {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE))
    if (c?.confirmed) ({ confirmed, version, outbox } = c)
  } catch {}
}
rebase()

function persist () {
  try { localStorage.setItem(CACHE, JSON.stringify({ confirmed, version, outbox })) } catch {}
}
function rebase () {
  state = outbox.reduce((s, q) => {
    try { return apply(s, q.action, q.ctx) } catch { return s }
  }, confirmed)
}
const emit = ev => listeners.forEach(f => f({ online, pending: outbox.length, ...ev }))

export const getState = () => state
export const getSession = () => session
export const onChange = f => listeners.add(f)
export const status = () => ({ online, pending: outbox.length })
// True once a copy of the school from the server is held (cached or fetched).
export const synced = () => version > 0

function saveSession (s) {
  session = s
  if (s) localStorage.setItem(SESSION, JSON.stringify(s)); else localStorage.removeItem(SESSION)
}
function forget () {
  saveSession(null)
  confirmed = initial(); version = 0; outbox = []; rebase()
  localStorage.removeItem(CACHE)
}

async function request (path, body, { auth = true } = {}) {
  const headers = {}
  if (body) headers['content-type'] = 'application/json'
  if (auth && session?.token) headers.authorization = 'Bearer ' + session.token
  const res = await fetch(API + path, body ? { method: 'POST', headers, body: JSON.stringify(body) } : { headers, cache: 'no-store' })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new ActionError(json.error || 'Erreur du serveur.', res.status)
    err.server = json
    if (auth && res.status === 401) { forget(); emit({ unauthorized: true }) }
    throw err
  }
  return json
}

// ---- Account --------------------------------------------------------------
export async function login (username, password) {
  const { token, user } = await request('/api/login', { username, password }, { auth: false })
  forget()
  saveSession({ token, user })
  return user
}
export async function logout () {
  const s = session
  forget()
  if (s) fetch(API + '/api/logout', { method: 'POST', headers: { authorization: 'Bearer ' + s.token } }).catch(() => {})
}
export async function changePassword (current, next) {
  const { user } = await request('/api/password', { current, next })
  saveSession({ ...session, user })
  return user
}
export const publicSchool = () => request('/api/school', null, { auth: false })
export const listAccounts = async () => (await request('/api/accounts')).accounts
// Administration account routes; answers that carry the state are applied at once.
export async function admin (path, body) {
  const res = await request('/api/accounts' + path, body)
  if (res.state && typeof res.version === 'number') { accept(res); rebase(); persist(); emit({ remote: true }) }
  return res
}

// ---- State ----------------------------------------------------------------
// Apply a change now; throws ActionError if the change is invalid.
export function commit (action, ctx) {
  state = apply(state, action, ctx)
  outbox.push({ action, ctx })
  persist()
  flush()
  return state
}

function accept ({ state: s, version: v }) {
  if (typeof v !== 'number' || !s) return
  confirmed = s
  version = v
}

export async function flush () {
  if (flushing || !session?.token) return
  flushing = true
  clearTimeout(retry)
  let rejected = null
  try {
    while (outbox.length && session?.token) {
      try {
        accept(await request('/api/actions', outbox[0]))
        outbox.shift()
      } catch (e) {
        if (e.status === 401) return
        if (e instanceof ActionError && e.status < 500) {
          // The server refused it (e.g. slot taken meanwhile): drop it.
          outbox.shift()
          if (e.server?.state) accept(e.server)
          rejected = e.message
        } else throw e
      }
    }
    online = true
  } catch {
    online = false
    retry = setTimeout(flush, 8000)
  } finally {
    flushing = false
    if (session?.token) {
      rebase()
      persist()
      emit({ remote: true, rejected })
    }
  }
}

export async function refresh () {
  if (!session?.token) return
  try {
    const s = await request('/api/state')
    online = true
    if (s.version !== version) {
      accept(s)
      rebase()
      persist()
      emit({ remote: true })
    } else emit({})
  } catch (e) {
    if (e.status !== 401) { online = false; emit({}) }
  }
}

export function connect () {
  refresh()
  flush()
  if (connected) return
  connected = true
  addEventListener('online', () => { flush(); refresh() })
  addEventListener('offline', () => { online = false; emit({}) })
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { flush(); refresh() } })
  if (typeof EventSource === 'undefined') return
  const open = () => {
    const es = new EventSource(API + '/api/events')
    es.addEventListener('version', e => {
      if (Number(e.data) !== version && !outbox.length) refresh()
    })
    es.onerror = () => { es.close(); setTimeout(open, 10000) }
  }
  open()
}
