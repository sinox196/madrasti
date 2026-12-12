// Every change to the school data goes through apply(). The app runs it
// optimistically and the API server runs it again as the source of truth,
// so both sides always agree on the result.
import { names, classes, subjects, days, slots, clubs, documentTypes, TODAY, DEFAULT_SCHOOL } from './constants.js'
import { initial } from './initial.js'

export class ActionError extends Error {
  constructor (message, status = 400) { super(message); this.status = status }
}

const fail = (m, s) => { throw new ActionError(m, s) }
const int = (v, min, max) => {
  const n = Number(v)
  if (!Number.isInteger(n) || n < min || n > max) fail('Valeur invalide.')
  return n
}
const index = (arr, v) => int(v, 0, arr.length - 1)
// Drop control characters, collapse to the form limits used in the UI.
const text = (v, max = 90, required = true) => {
  const s = String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max)
  if (required && !s) fail('Ce champ est obligatoire.')
  return s
}
const isoDate = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : fail('Date invalide.')
const clock = v => /^\d{2}:\d{2}$/.test(String(v)) ? String(v) : fail('Heure invalide.')
const mark = v => {
  if (v === null || v === '' || v === undefined) return null
  const n = Number(v)
  if (!Number.isFinite(n) || n < 0 || n > 20) fail('Les notes vont de 0 à 20.')
  return Math.round(n * 4) / 4
}

// Which demo profiles may run each action (0 parent, 1 élève, 2 prof, 3 admin).
const ALL = [0, 1, 2, 3]
const allowed = {
  silent: ALL, language: ALL, privacy: [0, 1], readAlerts: ALL, seen: ALL, chat: ALL, reset: [3],
  meal: [0], club: [0], toggleTask: [0, 1], justify: [0], complaint: [0], request: [0], book: [0], pay: [0, 3],
  validate: [3], ready: [3], ticket: [3], addNews: [3], addStudent: [3], schedule: [3], school: [3],
  approve: [2, 3], exam: [2, 3], remark: [2, 3],
  addTask: [2], grade: [2], call: [2]
}
export const ACTIONS = Object.keys(allowed)

const pupil = (d, k) => d.students[k][0]
const audience = k => (k ? [0] : [0, 1]) // the student profile is enrolled in 6ᵉ A
function notify (d, title, to) {
  d.alerts.unshift({ title, to })
  d.alerts.length = Math.min(d.alerts.length, 60)
  to.forEach(j => { d.read[j] = false })
}

export function apply (state, action, ctx) {
  const d = structuredClone(state)
  const r = int(ctx?.r, 0, 3)
  const k = int(ctx?.k ?? 0, 0, classes.length - 1)
  const a = action || {}
  if (!allowed[a.type]) fail('Action inconnue.')
  if (!allowed[a.type].includes(r)) fail('Action non autorisée pour ce profil.', 403)

  switch (a.type) {
    case 'silent': d.silent[r] = !d.silent[r]; break
    case 'language': d.arabic[r] = !d.arabic[r]; break
    case 'privacy': d.private[r] = !d.private[r]; break
    case 'readAlerts': d.read[r] = true; break
    case 'seen': {
      const i = int(a.i, 0, 3)
      d.messages.forEach(m => { if (m.from === i && m.to === r) m.seen = true })
      break
    }
    case 'meal': case 'club': {
      const i = a.type === 'meal' ? int(a.i, 0, 4) : index(clubs, a.i)
      const arr = d[a.type === 'meal' ? 'meals' : 'clubs'][k]
      arr[i] = !arr[i]
      notify(d, (a.type === 'meal' ? 'Cantine · ' + days[i] : clubs[i][0]) + ' · ' + pupil(d, k) + (arr[i] ? ' · Confirmé' : ' · Annulé'), k ? [3] : [1, 3])
      break
    }
    case 'validate': {
      const t = d.attendance[index(d.attendance, a.i)]
      t.valid = true
      notify(d, 'Justificatif accepté · ' + d.students[t.k][t.id], [0])
      break
    }
    case 'toggleTask': { const t = d.tasks[index(d.tasks, a.i)]; t.done = !t.done; break }
    case 'ready': {
      const q = d.requests[index(d.requests, a.i)]
      q.ready = true
      notify(d, 'Document disponible · ' + q.title, q.k ? [0] : [0, 1])
      break
    }
    case 'approve': {
      const t = d.appointments[index(d.appointments, a.i)]
      if (r !== 3 && t.with !== r) fail('Ce rendez-vous ne vous concerne pas.', 403)
      t.ok = true
      notify(d, 'Rendez-vous confirmé · 19 décembre à ' + t.hour, [0])
      break
    }
    case 'exam': {
      const g = index(classes, a.group), topic = text(a.topic)
      d.exams.push({ k: g, s: r === 3 ? index(subjects, a.sub ?? 0) : 0, date: isoDate(a.date), time: clock(a.time), topic })
      notify(d, 'Évaluation · ' + classes[g] + ' · ' + topic, audience(g))
      break
    }
    case 'remark': {
      const id = index(d.students[k], a.student)
      d.remarks.unshift({ k, id, by: names[r], text: text(a.text, 600), date: TODAY })
      if (id === 0) notify(d, 'Observation · ' + pupil(d, k), audience(k))
      break
    }
    case 'complaint': {
      const g = index(classes, a.group), title = text(a.title)
      d.complaints.unshift({ k: g, title, text: text(a.text, 600) })
      notify(d, 'Réclamation · ' + title, [3])
      break
    }
    case 'ticket': {
      const q = d.complaints[index(d.complaints, a.i)]
      q.reply = text(a.text, 600)
      notify(d, 'Réponse de la direction · ' + q.title, [0])
      break
    }
    case 'reset': return { ...initial(), school: d.school || { ...DEFAULT_SCHOOL } } // keep the school's identity
    case 'school':
      d.school = { name: text(a.name, 60), city: text(a.city, 40, false), year: text(a.year, 20, false) }
      break
    case 'chat': {
      const i = int(a.i, 0, 3)
      if (i === r) fail('Destinataire invalide.')
      d.messages.push({ from: r, to: i, text: text(a.text, 600) })
      d.messages.length > 500 && d.messages.splice(0, d.messages.length - 500)
      notify(d, 'Nouveau message de ' + names[r], [i])
      break
    }
    case 'addTask': {
      const g = index(classes, a.group), title = text(a.title)
      d.tasks.unshift({ k: g, s: 0, title, date: isoDate(a.date), desc: text(a.text, 600) })
      notify(d, 'Nouveau devoir · ' + classes[g] + ' · ' + title, audience(g))
      break
    }
    case 'grade': {
      const values = d.students[k].map((_, h) => mark(a.values?.[h]))
      if (values.every(v => v === null)) fail('Saisissez au moins une note.')
      const g = { s: 0, date: TODAY, label: text(a.label), values }
      if (a.i === undefined || a.i === null) d.grades[k].unshift(g)
      else d.grades[k][index(d.grades[k], a.i)] = g
      notify(d, 'Notes de maths publiées · ' + classes[k], audience(k))
      break
    }
    case 'call': {
      const states = ['Présent', 'Absent', 'En retard']
      d.students[k].forEach((n, h) => {
        const state = a.states?.[h]
        if (!states.includes(state)) fail('Appel incomplet.')
        const t = d.attendance.find(q => q.id === h && q.k === k && q.date === TODAY)
        if (t?.state === state) return
        if (t) Object.assign(t, { state, reason: '', valid: false })
        else d.attendance.push({ k, id: h, date: TODAY, state, reason: '' })
        if (h === 0 && state !== 'Présent') notify(d, n + ' · ' + state, audience(k))
      })
      break
    }
    case 'justify': {
      const t = d.attendance[index(d.attendance, a.i)]
      t.reason = text(a.text, 600)
      notify(d, 'Motif à vérifier · ' + pupil(d, t.k), [3])
      break
    }
    case 'schedule': {
      const day = index(days, a.day), cur = d.schedule[k][day]
      d.schedule[k][day] = cur.map((_, h) => index(subjects, a.subjects?.[h]))
      notify(d, 'Planning modifié · ' + classes[k], k ? [0, 2] : [0, 1, 2])
      break
    }
    case 'addNews': {
      const title = text(a.title)
      d.news.unshift({ title, body: text(a.text, 600), date: TODAY })
      notify(d, title, [0, 1, 2])
      break
    }
    case 'pay': {
      const i = index(d.fees, a.i)
      if (d.fees[i]) fail('Déjà réglé.', 409)
      d.fees[i] = true
      notify(d, 'Paiement simulé · ' + d.students[i][0], [r === 3 ? 0 : 3])
      break
    }
    case 'request': {
      const g = index(classes, a.group)
      d.requests.unshift({ title: documentTypes[index(documentTypes, a.doc)], k: g })
      notify(d, 'Nouvelle demande · ' + pupil(d, g), [3])
      break
    }
    case 'book': {
      const who = int(a.who, 0, 1) + 2, hour = slots[index(slots, a.slot)]
      if (d.appointments.some(t => t.hour === hour)) fail('Ce créneau est déjà réservé. Choisissez une autre heure.', 409)
      d.appointments.push({ k: index(classes, a.group), with: who, hour, subject: text(a.subject) })
      notify(d, 'Rendez-vous demandé · ' + hour, [who])
      break
    }
    case 'addStudent': {
      const g = index(classes, a.group)
      if (d.students[g].length >= 60) fail('Classe complète.', 409)
      d.students[g].push(text(a.name))
      break
    }
  }
  return d
}
