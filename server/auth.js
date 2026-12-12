// Password hashing (scrypt) and session tokens.
import { scrypt, randomBytes, timingSafeEqual, createHash } from 'node:crypto'
import { promisify } from 'node:util'

const scryptAsync = promisify(scrypt)
const N = 16384, R = 8, P = 1, LEN = 64

export async function hashPassword (password) {
  const salt = randomBytes(16)
  const key = await scryptAsync(password, salt, LEN, { N, r: R, p: P })
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`
}

export async function verifyPassword (password, stored) {
  const [kind, n, r, p, salt, key] = String(stored || '').split('$')
  if (kind !== 'scrypt') return false
  const expected = Buffer.from(key, 'base64')
  const actual = await scryptAsync(password, Buffer.from(salt, 'base64'), expected.length, { N: +n, r: +r, p: +p })
  return timingSafeEqual(actual, expected)
}

// A hash to compare against when the account does not exist, so a wrong
// username costs the same time as a wrong password.
export const dummyHash = await hashPassword(randomBytes(12).toString('hex'))

export const newToken = () => randomBytes(32).toString('base64url')
export const tokenHash = token => createHash('sha256').update(String(token)).digest('hex')
export const randomPassword = () => randomBytes(9).toString('base64url')
export const SESSION_DAYS = 30
