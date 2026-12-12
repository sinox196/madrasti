// Persistence: the school state (one JSON document), the account credentials
// and the sessions. Postgres when DATABASE_URL is set (Railway), otherwise in
// memory for local development.
import pg from 'pg'
import { initial } from '../shared/initial.js'

const ID = 'school'

function memoryStore () {
  let doc = { state: initial(), version: 1 }
  const creds = new Map() // id -> { id, username, hash, must_change }
  const sessions = new Map() // token hash -> { uid, expires, dev }
  console.warn('DATABASE_URL not set: using in-memory storage (data resets on restart).')
  return {
    kind: 'memory',
    read: async () => doc,
    update: async fn => { doc = { state: fn(doc.state), version: doc.version + 1 }; return doc },
    ping: async () => true,
    credentials: async () => [...creds.values()].map(c => ({ ...c })),
    credByName: async username => [...creds.values()].find(c => c.username === username) || null,
    cred: async id => creds.get(id) || null,
    createCred: async c => {
      if ([...creds.values()].some(x => x.username === c.username)) throw Object.assign(new Error('duplicate'), { code: '23505' })
      creds.set(c.id, { ...c })
    },
    setPassword: async (id, hash, mustChange) => { Object.assign(creds.get(id), { hash, must_change: mustChange }) },
    removeCred: async id => { creds.delete(id); for (const [h, s] of sessions) if (s.uid === id) sessions.delete(h) },
    createSession: async (hash, uid, expires, dev = false) => { sessions.set(hash, { uid, expires, dev }) },
    session: async hash => { const s = sessions.get(hash); return s && s.expires > Date.now() ? { uid: s.uid, dev: s.dev } : null },
    deleteSession: async hash => { sessions.delete(hash) },
    deleteSessionsFor: async (uid, keep) => { for (const [h, s] of sessions) if (s.uid === uid && h !== keep) sessions.delete(h) },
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
    id text PRIMARY KEY, version integer NOT NULL, data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
  )`)
  // The first versions held demo data with four fixed accounts: start empty.
  await pool.query('DROP TABLE IF EXISTS sessions, accounts')
  await pool.query("DELETE FROM school_state WHERE id = 'al-amal' OR (id = $1 AND NOT (data ? 'users'))", [ID])
  await pool.query(`CREATE TABLE IF NOT EXISTS credentials (
    id text PRIMARY KEY, username text UNIQUE NOT NULL, hash text NOT NULL,
    must_change boolean NOT NULL DEFAULT true, updated_at timestamptz NOT NULL DEFAULT now()
  )`)
  await pool.query(`CREATE TABLE IF NOT EXISTS user_sessions (
    token_hash text PRIMARY KEY, uid text NOT NULL, dev boolean NOT NULL DEFAULT false, expires_at timestamptz NOT NULL
  )`)
  await pool.query('INSERT INTO school_state (id, version, data) VALUES ($1, 1, $2) ON CONFLICT (id) DO NOTHING', [ID, initial()])
  await pool.query('DELETE FROM user_sessions WHERE expires_at < now()')

  const one = async (sql, args) => (await pool.query(sql, args)).rows[0] || null
  const cols = 'id, username, hash, must_change'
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
    credentials: async () => (await pool.query(`SELECT ${cols} FROM credentials`)).rows,
    credByName: username => one(`SELECT ${cols} FROM credentials WHERE username = $1`, [username]),
    cred: id => one(`SELECT ${cols} FROM credentials WHERE id = $1`, [id]),
    createCred: async c => {
      await pool.query('INSERT INTO credentials (id, username, hash, must_change) VALUES ($1, $2, $3, $4)', [c.id, c.username, c.hash, c.must_change])
    },
    setPassword: async (id, hash, mustChange) => {
      await pool.query('UPDATE credentials SET hash = $2, must_change = $3, updated_at = now() WHERE id = $1', [id, hash, mustChange])
    },
    removeCred: async id => {
      await pool.query('DELETE FROM credentials WHERE id = $1', [id])
      await pool.query('DELETE FROM user_sessions WHERE uid = $1', [id])
    },
    createSession: async (hash, uid, expires, dev = false) => {
      await pool.query('INSERT INTO user_sessions (token_hash, uid, dev, expires_at) VALUES ($1, $2, $3, $4)', [hash, uid, dev, new Date(expires)])
    },
    session: hash => one('SELECT uid, dev FROM user_sessions WHERE token_hash = $1 AND expires_at > now()', [hash]),
    deleteSession: async hash => { await pool.query('DELETE FROM user_sessions WHERE token_hash = $1', [hash]) },
    deleteSessionsFor: async (uid, keep) => { await pool.query('DELETE FROM user_sessions WHERE uid = $1 AND token_hash <> $2', [uid, keep || '']) },
    deleteDevSessions: async () => { await pool.query('DELETE FROM user_sessions WHERE dev') }
  }
}
