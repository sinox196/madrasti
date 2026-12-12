// Persistence: the shared school state, the four profile accounts and their
// sessions. Postgres when DATABASE_URL is set (Railway), otherwise in memory
// for local development.
import pg from 'pg'
import { initial } from '../shared/initial.js'
import { names, usernames } from '../shared/constants.js'

const ID = 'school'
const seedUsers = () => usernames.map((username, role) => ({ role, username, name: names[role], hash: null, must_change: false }))

function memoryStore () {
  let doc = { state: initial(), version: 1 }
  const users = seedUsers()
  const sessions = new Map()
  console.warn('DATABASE_URL not set: using in-memory storage (data resets on restart).')
  return {
    kind: 'memory',
    read: async () => doc,
    update: async fn => { doc = { state: fn(doc.state), version: doc.version + 1 }; return doc },
    ping: async () => true,
    users: async () => users.map(u => ({ ...u })),
    userByName: async username => users.find(u => u.username === username) || null,
    user: async role => users[role] || null,
    setPassword: async (role, hash, mustChange) => { Object.assign(users[role], { hash, must_change: mustChange }) },
    createSession: async (hash, role, expires, dev = false) => { sessions.set(hash, { role, expires, dev }) },
    session: async hash => {
      const s = sessions.get(hash)
      if (!s || s.expires < Date.now()) return null
      return { role: s.role, dev: s.dev }
    },
    deleteSession: async hash => { sessions.delete(hash) },
    deleteSessionsFor: async (role, keep) => { for (const [h, s] of sessions) if (s.role === role && h !== keep && !s.dev) sessions.delete(h) },
    deleteDevSessions: async () => { for (const [h, s] of sessions) if (s.dev) sessions.delete(h) }
  }
}

export async function createStore (url = process.env.DATABASE_URL) {
  if (!url) return memoryStore()

  const internal = /\.railway\.internal(:|\/|$)/.test(url) || /localhost|127\.0\.0\.1/.test(url)
  const pool = new pg.Pool({
    connectionString: url,
    ssl: internal || process.env.PGSSL === 'disable' ? false : { rejectUnauthorized: false },
    max: 5
  })
  await pool.query(`CREATE TABLE IF NOT EXISTS school_state (
    id text PRIMARY KEY,
    version integer NOT NULL,
    data jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`)
  await pool.query(`CREATE TABLE IF NOT EXISTS accounts (
    role integer PRIMARY KEY,
    username text UNIQUE NOT NULL,
    name text NOT NULL,
    hash text,
    must_change boolean NOT NULL DEFAULT false,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`)
  await pool.query(`CREATE TABLE IF NOT EXISTS sessions (
    token_hash text PRIMARY KEY,
    role integer NOT NULL REFERENCES accounts(role) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
  )`)
  // Earlier versions stored the state under a school-specific key.
  await pool.query("UPDATE school_state SET id = $1 WHERE id = 'al-amal' AND NOT EXISTS (SELECT 1 FROM school_state WHERE id = $1)", [ID])
  await pool.query('INSERT INTO school_state (id, version, data) VALUES ($1, 1, $2) ON CONFLICT (id) DO NOTHING', [ID, initial()])
  for (const u of seedUsers()) {
    await pool.query('INSERT INTO accounts (role, username, name) VALUES ($1, $2, $3) ON CONFLICT (role) DO NOTHING', [u.role, u.username, u.name])
  }
  await pool.query('ALTER TABLE sessions ADD COLUMN IF NOT EXISTS dev boolean NOT NULL DEFAULT false')
  await pool.query('DELETE FROM sessions WHERE expires_at < now()')

  const one = async (sql, args) => (await pool.query(sql, args)).rows[0] || null
  return {
    kind: 'postgres',
    async read () {
      const row = await one('SELECT version, data FROM school_state WHERE id = $1', [ID])
      return { state: row.data, version: row.version }
    },
    async update (fn) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const { rows } = await client.query('SELECT version, data FROM school_state WHERE id = $1 FOR UPDATE', [ID])
        const state = fn(rows[0].data)
        const version = rows[0].version + 1
        await client.query('UPDATE school_state SET version = $2, data = $3, updated_at = now() WHERE id = $1', [ID, version, state])
        await client.query('COMMIT')
        return { state, version }
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {})
        throw e
      } finally {
        client.release()
      }
    },
    ping: async () => { await pool.query('SELECT 1'); return true },
    users: async () => (await pool.query('SELECT role, username, name, hash, must_change FROM accounts ORDER BY role')).rows,
    userByName: username => one('SELECT role, username, name, hash, must_change FROM accounts WHERE username = $1', [username]),
    user: role => one('SELECT role, username, name, hash, must_change FROM accounts WHERE role = $1', [role]),
    setPassword: async (role, hash, mustChange) => {
      await pool.query('UPDATE accounts SET hash = $2, must_change = $3, updated_at = now() WHERE role = $1', [role, hash, mustChange])
    },
    createSession: async (hash, role, expires, dev = false) => {
      await pool.query('INSERT INTO sessions (token_hash, role, expires_at, dev) VALUES ($1, $2, $3, $4)', [hash, role, new Date(expires), dev])
    },
    session: hash => one('SELECT role, dev FROM sessions WHERE token_hash = $1 AND expires_at > now()', [hash]),
    deleteSession: async hash => { await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hash]) },
    deleteSessionsFor: async (role, keep) => { await pool.query('DELETE FROM sessions WHERE role = $1 AND token_hash <> $2 AND NOT dev', [role, keep || '']) },
    deleteDevSessions: async () => { await pool.query('DELETE FROM sessions WHERE dev') }
  }
}
