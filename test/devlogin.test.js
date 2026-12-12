// With DEV_LOGIN=1, "admin" / "admin" signs in as the administration.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'

const PORT = 4100 + Math.floor(Math.random() * 90)
const base = `http://127.0.0.1:${PORT}`
let proc
before(async () => {
  const env = { ...process.env, PORT: String(PORT), DEV_LOGIN: '1' }
  delete env.DATABASE_URL; delete env.ADMIN_PASSWORD
  proc = spawn(process.execPath, ['server/index.js'], { env, stdio: ['ignore', 'pipe', 'ignore'] })
  await new Promise(resolve => proc.stdout.on('data', b => String(b).includes('listening') && resolve()))
})
after(() => proc.kill())
const call = async (path, body, token) => {
  const headers = { 'content-type': 'application/json' }
  if (token) headers.authorization = 'Bearer ' + token
  const res = await fetch(base + path, body ? { method: 'POST', headers, body: JSON.stringify(body) } : { headers })
  return { status: res.status, body: await res.json() }
}

test('admin / admin works as the administration, without a forced password change', async () => {
  assert.equal((await call('/api/login', { username: 'admin', password: 'wrong' })).status, 401)
  const { body } = await call('/api/login', { username: 'Admin', password: 'admin' })
  assert.equal(body.user.role, 3)
  assert.equal(body.user.dev, true)
  assert.equal((await call('/api/state', null, body.token)).status, 200)
  assert.equal((await call('/api/accounts', null, body.token)).status, 200)
  assert.equal((await call('/api/actions', { action: { type: 'addClass', name: '6ᵉ A' } }, body.token)).status, 200)
  assert.equal((await call('/api/accounts', { role: 3, name: 'Direction', username: 'direction', password: 'temp-pass-1' }, body.token)).status, 200)
  const state = (await call('/api/state', null, body.token)).body.state
  assert.deepEqual([state.classes, state.users.map(u => u.username)], [['6ᵉ A'], ['direction']])
  assert.equal((await call('/api/password', { current: 'admin', next: 'something-else' }, body.token)).status, 403)
})
