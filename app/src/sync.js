// Offline-first sync with the Madrasti API.
// Changes are applied locally at once, queued in an outbox (persisted), then
// replayed against the server, which re-runs the same reducer and answers with
// the authoritative state. Other devices learn about changes through SSE.
import { apply, ActionError } from '../../shared/reducer.js'
import { initial } from '../../shared/initial.js'

const API = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
const CACHE = 'madrasti.cache.v1'

let confirmed = initial() // last state acknowledged by the server
let version = 0
let outbox = [] // [{ action, ctx }]
let state = confirmed // confirmed + outbox, what the UI shows
let online = navigator.onLine
let flushing = false
let retry
const listeners = new Set()

try {
  const c = JSON.parse(localStorage.getItem(CACHE))
  if (c?.confirmed) ({ confirmed, version, outbox } = c)
} catch {}
rebase()

function persist () {
  try { localStorage.setItem(CACHE, JSON.stringify({ confirmed, version, outbox })) } catch {}
}
function rebase () {
  state = outbox.reduce((s, q) => {
    try { return apply(s, q.action, q.ctx) } catch { return s }
  }, confirmed)
}
function emit (remote) { listeners.forEach(f => f({ remote, online, pending: outbox.length })) }

export const getState = () => state
export const onChange = f => listeners.add(f)
export const status = () => ({ online, pending: outbox.length })

// Apply a change now; throws ActionError if the change is invalid.
export function commit (action, ctx) {
  state = apply(state, action, ctx)
  outbox.push({ action, ctx })
  persist()
  flush()
  return state
}

async function request (path, body) {
  const res = await fetch(API + path, body
    ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
    : { cache: 'no-store' })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new ActionError(json.error || 'Erreur du serveur.', res.status)
    err.server = json
    throw err
  }
  return json
}

function accept ({ state: s, version: v }) {
  if (typeof v !== 'number' || !s) return
  confirmed = s
  version = v
}

export async function flush () {
  if (flushing) return
  flushing = true
  clearTimeout(retry)
  let rejected = null
  try {
    while (outbox.length) {
      try {
        accept(await request('/api/actions', outbox[0]))
        outbox.shift()
      } catch (e) {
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
    rebase()
    persist()
    emit(true)
    if (rejected) listeners.forEach(f => f({ rejected }))
  }
}

export async function refresh () {
  try {
    const s = await request('/api/state')
    online = true
    if (s.version !== version) {
      accept(s)
      rebase()
      persist()
      emit(true)
    } else emit(false)
  } catch {
    online = false
    emit(false)
  }
}

export function connect () {
  refresh()
  flush()
  addEventListener('online', () => { flush(); refresh() })
  addEventListener('offline', () => { online = false; emit(false) })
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
