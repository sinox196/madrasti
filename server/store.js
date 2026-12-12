// Persistence for the shared school state: Postgres when DATABASE_URL is set
// (Railway), otherwise an in-memory copy for local development.
import pg from 'pg'
import { initial } from '../shared/initial.js'

const ID = 'al-amal'

export async function createStore (url = process.env.DATABASE_URL) {
  if (!url) {
    let doc = { state: initial(), version: 1 }
    console.warn('DATABASE_URL not set: using in-memory storage (data resets on restart).')
    return {
      kind: 'memory',
      read: async () => doc,
      // fn receives the current doc and returns the next state (or throws).
      update: async fn => { doc = { state: fn(doc.state), version: doc.version + 1 }; return doc },
      ping: async () => true
    }
  }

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
  await pool.query(
    'INSERT INTO school_state (id, version, data) VALUES ($1, 1, $2) ON CONFLICT (id) DO NOTHING',
    [ID, initial()]
  )

  return {
    kind: 'postgres',
    async read () {
      const { rows } = await pool.query('SELECT version, data FROM school_state WHERE id = $1', [ID])
      return { state: rows[0].data, version: rows[0].version }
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
    ping: async () => { await pool.query('SELECT 1'); return true }
  }
}
