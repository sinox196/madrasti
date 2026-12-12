// Helpers over the school state, used by the reducer and the app.
import { TZ } from './constants.js'

export const DEV_ID = 'dev'
export const DEV_USER = Object.freeze({ id: DEV_ID, role: 3, name: 'Développeur', username: 'admin', dev: true })

export const skey = (k, i) => k + ':' + i
export const findUser = (d, id) => id === DEV_ID ? DEV_USER : (d.users || []).find(u => u.id === id) || null
export const userIds = (d, role) => d.users.filter(u => u.role === role).map(u => u.id)
export const hasChild = (u, k, i) => (u.children || []).some(c => c.k === k && c.i === i)
// The student's own account and the parents linked to that student.
export const family = (d, k, i) => d.users.filter(u => (u.role === 1 && u.k === k && u.i === i) || (u.role === 0 && hasChild(u, k, i))).map(u => u.id)
// Every student account and parent with a child in class k.
export const classFamilies = (d, k) => d.users.filter(u => (u.role === 1 && u.k === k) || (u.role === 0 && (u.children || []).some(c => c.k === k))).map(u => u.id)
export const teachersOf = (d, k) => d.users.filter(u => u.role === 2 && (u.classes || []).includes(k))
export const childrenOf = u => u.role === 0 ? (u.children || []) : u.role === 1 && u.k != null ? [{ k: u.k, i: u.i }] : []

// Dates are ISO days (YYYY-MM-DD) in the school's time zone.
export const isoDay = (date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
export const addDays = (iso, n) => { const t = new Date(iso + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
export const weekday = iso => (new Date(iso + 'T12:00:00Z').getUTCDay() + 6) % 7 // 0 = Monday … 6 = Sunday
export const clockNow = (date = new Date()) => new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(date)
