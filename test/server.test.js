// Starts the real server (in-memory storage) and checks sign-in and access rules.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'

const PORT = 3900 + Math.floor(Math.random() * 90)
const base = `http://127.0.0.1:${PORT}`
let proc

before(async () => {
  const env = { ...process.env, PORT: String(PORT), ADMIN_PASSWORD: 'admin-secret-1', DEV_LOGIN: '0' }
  delete env.DATABASE_URL
  proc = spawn(process.execPath, ['server/index.js'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise(resolve => proc.stdout.on('data', b => String(b).includes('listening') && resolve()))
})
after(() => proc.kill())

const call = async (path, body, token) => {
  const headers = { 'content-type': 'application/json' }
  if (token) headers.authorization = 'Bearer ' + token
  const res = await fetch(base + path, body ? { method: 'POST', headers, body: JSON.stringify(body) } : { headers })
  return { status: res.status, body: await res.json() }
}
const signIn = async (username, password) => (await call('/api/login', { username, password })).body.token

test('data is private until signed in', async () => {
  assert.equal((await call('/api/state')).status, 401)
  assert.equal((await call('/api/actions', { action: { type: 'silent' } })).status, 401)
})

test('wrong credentials are refused', async () => {
  assert.equal((await call('/api/login', { username: 'sami.benali', password: 'nope-nope' })).status, 401)
  assert.equal((await call('/api/login', { username: 'nobody', password: 'admin-secret-1' })).status, 401)
  // profiles without a password yet cannot sign in
  assert.equal((await call('/api/login', { username: 'amel.trabelsi', password: '' })).status, 401)
})

test('admin activates a profile, which must then choose its own password', async () => {
  const admin = await signIn('Sami.BenAli ', 'admin-secret-1')
  assert.ok(admin)
  assert.equal((await call('/api/accounts/password', { role: 2, password: 'short' }, admin)).status, 400)
  assert.equal((await call('/api/accounts/password', { role: 2, password: 'temp-pass-22' }, admin)).status, 200)

  const prof = await signIn('ines.mansour', 'temp-pass-22')
  assert.equal((await call('/api/me', null, prof)).body.user.mustChange, true)
  assert.equal((await call('/api/state', null, prof)).status, 403)
  assert.equal((await call('/api/password', { current: 'temp-pass-22', next: 'ines-own-pass' }, prof)).status, 200)
  assert.equal((await call('/api/state', null, prof)).status, 200)
  assert.equal(await signIn('ines.mansour', 'temp-pass-22'), undefined)
  assert.ok(await signIn('ines.mansour', 'ines-own-pass'))
})

test('the profile comes from the session, not from the request', async () => {
  const admin = await signIn('sami.benali', 'admin-secret-1')
  await call('/api/accounts/password', { role: 0, password: 'parent-pass-1' }, admin)
  const parent = await signIn('amel.trabelsi', 'parent-pass-1')
  await call('/api/password', { current: 'parent-pass-1', next: 'parent-pass-2' }, parent)
  const res = await call('/api/actions', { action: { type: 'addNews', title: 'x', text: 'y' }, ctx: { r: 3, k: 0 } }, parent)
  assert.equal(res.status, 403)
  assert.equal((await call('/api/accounts', null, parent)).status, 403)
  assert.equal((await call('/api/actions', { action: { type: 'addNews', title: 'Info', text: 'Bonjour' }, ctx: { k: 0 } }, admin)).status, 200)
})

test('the developer login is off unless DEV_LOGIN=1', async () => {
  assert.equal((await call('/api/login', { username: 'admin', password: 'admin' })).status, 401)
})

test('logout ends the session', async () => {
  const admin = await signIn('sami.benali', 'admin-secret-1')
  assert.equal((await call('/api/logout', {}, admin)).status, 200)
  assert.equal((await call('/api/state', null, admin)).status, 401)
})
