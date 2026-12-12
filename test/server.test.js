// Starts the real server (in-memory storage) and checks accounts, sign-in and access rules.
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

test('without DEV_LOGIN a "directeur" account is created from ADMIN_PASSWORD', async () => {
  assert.equal((await call('/api/login', { username: 'admin', password: 'admin' })).status, 401)
  assert.ok(await signIn('Directeur ', 'admin-secret-1'))
})

test('the administration creates accounts, which must set their own password', async () => {
  const admin = await signIn('directeur', 'admin-secret-1')
  assert.equal((await call('/api/actions', { action: { type: 'addClass', name: '6ᵉ A' } }, admin)).status, 200)
  const created = await call('/api/accounts', { role: 2, name: 'Inès M.', username: 'ines', password: 'temp-pass-22', subject: 0, classes: [0] }, admin)
  assert.equal(created.status, 200)
  assert.equal((await call('/api/accounts', { role: 0, name: 'Dup', username: 'ines', password: 'temp-pass-22' }, admin)).status, 409)
  assert.equal((await call('/api/accounts', { role: 0, name: 'Short', username: 'x1x', password: 'short' }, admin)).status, 400)

  const prof = await signIn('ines', 'temp-pass-22')
  assert.equal((await call('/api/me', null, prof)).body.user.mustChange, true)
  assert.equal((await call('/api/state', null, prof)).status, 403)
  assert.equal((await call('/api/password', { current: 'temp-pass-22', next: 'ines-own-pass' }, prof)).status, 200)
  assert.equal((await call('/api/state', null, prof)).status, 200)
  assert.equal((await call('/api/accounts', null, prof)).status, 403)
  // accounts can only be created through the account routes
  assert.equal((await call('/api/actions', { action: { type: 'addUser', id: 'abcdef123', role: 3, name: 'x', username: 'hacker' } }, admin)).status, 400)

  // deleting an account ends its sessions
  assert.equal((await call('/api/accounts/delete', { id: created.body.id }, admin)).status, 200)
  assert.equal((await call('/api/state', null, prof)).status, 401)
  assert.equal(await signIn('ines', 'ines-own-pass'), undefined)
})

test('a password reset by the administration signs the account out', async () => {
  const admin = await signIn('directeur', 'admin-secret-1')
  const { body } = await call('/api/accounts', { role: 0, name: 'Amel', username: 'amel', password: 'temp-pass-33' }, admin)
  const parent = await signIn('amel', 'temp-pass-33')
  await call('/api/accounts/password', { id: body.id, password: 'temp-pass-44' }, admin)
  assert.equal((await call('/api/me', null, parent)).status, 401)
  assert.ok(await signIn('amel', 'temp-pass-44'))
})

test('logout ends the session', async () => {
  const admin = await signIn('directeur', 'admin-secret-1')
  assert.equal((await call('/api/logout', {}, admin)).status, 200)
  assert.equal((await call('/api/state', null, admin)).status, 401)
})
