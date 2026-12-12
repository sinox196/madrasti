// Every change to the school data goes through apply(). The app runs it
// optimistically and the API server runs it again as the source of truth,
// so both sides always agree on the result.
//
// ctx = { uid }: the signed-in user id. The profile (role) and its rights
// always come from that account, never from the request.
import { subjects, days, documentTypes } from './constants.js'
import { findUser, skey, family, classFamilies, userIds, hasChild, isoDay } from './model.js'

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
// Drop control characters, apply the form limits used in the UI.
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
const USERNAME = /^[a-z0-9][a-z0-9._-]{2,39}$/

// Which profiles may run each action (0 parent, 1 élève, 2 prof, 3 admin).
const ALL = [0, 1, 2, 3]
const allowed = {
  silent: ALL, privacy: [0, 1], readAlerts: ALL, seen: ALL, chat: ALL,
  meal: [0], club: [0], toggleTask: [0, 1], justify: [0], complaint: [0], request: [0], book: [0], pay: [0, 3],
  validate: [3], ready: [3], ticket: [3], addNews: [3], addStudent: [3], schedule: [3], school: [3],
  addClass: [3], classSettings: [3], lunch: [3], addClub: [3], removeClub: [3], transport: [3],
  approve: [2, 3], exam: [2, 3], remark: [2, 3], call: [2, 3],
  addTask: [2], grade: [2],
  addUser: [3], updateUser: [3], removeUser: [3]
}
export const ACTIONS = Object.keys(allowed)
// Account changes also touch passwords, so only the server's account routes run them.
export const SERVER_ONLY = ['addUser', 'updateUser', 'removeUser']

function notify (d, title, to, except) {
  const ids = [...new Set(to)].filter(id => id && id !== except)
  if (!ids.length) return
  d.alerts.unshift({ title, to: ids, date: isoDay() })
  d.alerts.length = Math.min(d.alerts.length, 300)
  ids.forEach(id => { d.read[id] = false })
}

// Validate the links of an account (children, class, subject, classes).
function links (d, role, a) {
  if (role === 0) {
    const children = (Array.isArray(a.children) ? a.children : []).slice(0, 10).map(c => {
      const k = index(d.classes, c?.k)
      return { k, i: index(d.students[k], c?.i) }
    })
    return { children: children.filter((c, n) => children.findIndex(x => x.k === c.k && x.i === c.i) === n) }
  }
  if (role === 1) {
    const k = index(d.classes, a.k)
    if (a.i === null || a.i === undefined || a.i === '') {
      if (d.students[k].length >= 80) fail('Classe complète.', 409)
      d.students[k].push(text(a.name, 60))
      return { k, i: d.students[k].length - 1 }
    }
    const i = index(d.students[k], a.i)
    if (d.users.some(u => u.role === 1 && u.k === k && u.i === i && u.id !== a.id)) fail('Cet élève a déjà un compte.', 409)
    return { k, i }
  }
  if (role === 2) {
    const classes = [...new Set((Array.isArray(a.classes) ? a.classes : []).map(k => index(d.classes, k)))]
    return { subject: index(subjects, a.subject), classes }
  }
  return {}
}

export function apply (state, action, ctx) {
  const d = structuredClone(state)
  const me = findUser(d, ctx?.uid)
  if (!me) fail('Compte introuvable. Veuillez vous reconnecter.', 401)
  const r = me.role
  const a = action || {}
  if (!allowed[a.type]) fail('Action inconnue.')
  if (!allowed[a.type].includes(r)) fail('Action non autorisée pour ce profil.', 403)
  const today = isoDay()

  const student = (k, i) => { const kk = index(d.classes, k); return [kk, index(d.students[kk], i)] }
  // A parent acts for their own children; the administration for anyone.
  const mine = (k, i) => {
    const [kk, ii] = student(k, i)
    if (r === 0 && !hasChild(me, kk, ii)) fail('Cet élève n’est pas lié à votre compte.', 403)
    if (r === 1 && (me.k !== kk || me.i !== ii)) fail('Action non autorisée.', 403)
    return [kk, ii]
  }
  // A teacher works in their own classes; the administration everywhere.
  const teaches = k => {
    const kk = index(d.classes, k)
    if (r === 2 && !(me.classes || []).includes(kk)) fail('Vous n’enseignez pas dans cette classe.', 403)
    return kk
  }
  const admins = () => userIds(d, 3)

  switch (a.type) {
    case 'silent': d.silent[me.id] = !d.silent[me.id]; break
    case 'privacy': d.private[me.id] = !d.private[me.id]; break
    case 'readAlerts': d.read[me.id] = true; break
    case 'seen': d.messages.forEach(m => { if (m.from === a.with && m.to === me.id) m.seen = true }); break
    case 'chat': {
      const to = findUser(d, a.to)
      if (!to || to.id === me.id) fail('Destinataire invalide.')
      d.messages.push({ from: me.id, to: to.id, text: text(a.text, 600), at: new Date().toISOString() })
      if (d.messages.length > 3000) d.messages.splice(0, d.messages.length - 3000)
      notify(d, 'Nouveau message de ' + me.name, [to.id])
      break
    }
    case 'meal': {
      const [k, i] = mine(a.k, a.i), day = int(a.day, 0, 4), key = skey(k, i)
      const arr = d.meals[key] ||= []
      arr[day] = !arr[day]
      notify(d, 'Cantine · ' + days[day] + ' · ' + d.students[k][i] + (arr[day] ? ' · Réservé' : ' · Annulé'), [...admins(), ...family(d, k, i)], me.id)
      break
    }
    case 'club': {
      const [k, i] = mine(a.k, a.i), club = d.clubList.find(c => c.id === Number(a.club)) || fail('Activité introuvable.')
      const reg = d.clubs[skey(k, i)] ||= {}
      reg[club.id] = !reg[club.id]
      notify(d, club.name + ' · ' + d.students[k][i] + (reg[club.id] ? ' · Inscrit' : ' · Désinscrit'), [...admins(), ...family(d, k, i)], me.id)
      break
    }
    case 'toggleTask': {
      const t = d.tasks[index(d.tasks, a.i)]
      const [k, i] = r === 1 ? [me.k, me.i] : mine(a.k, a.si)
      if (t.k !== k) fail('Ce devoir ne concerne pas cet élève.', 403)
      const done = t.done ||= {}
      done[skey(k, i)] = !done[skey(k, i)]
      break
    }
    case 'justify': {
      const t = d.attendance[index(d.attendance, a.i)]
      mine(t.k, t.id)
      t.reason = text(a.text, 600)
      notify(d, 'Motif à vérifier · ' + d.students[t.k][t.id], admins())
      break
    }
    case 'validate': {
      const t = d.attendance[index(d.attendance, a.i)]
      t.valid = true
      notify(d, 'Justificatif accepté · ' + d.students[t.k][t.id], family(d, t.k, t.id))
      break
    }
    case 'complaint': {
      const [k, i] = mine(a.k, a.i), title = text(a.title)
      d.complaints.unshift({ k, i, by: me.id, title, text: text(a.text, 600), date: today })
      notify(d, 'Réclamation · ' + title, admins())
      break
    }
    case 'ticket': {
      const q = d.complaints[index(d.complaints, a.i)]
      q.reply = text(a.text, 600)
      notify(d, 'Réponse de la direction · ' + q.title, [q.by])
      break
    }
    case 'request': {
      const [k, i] = mine(a.k, a.i)
      d.requests.unshift({ title: documentTypes[index(documentTypes, a.doc)], k, i, by: me.id, date: today })
      notify(d, 'Demande de document · ' + d.students[k][i], admins())
      break
    }
    case 'ready': {
      const q = d.requests[index(d.requests, a.i)]
      q.ready = true
      notify(d, 'Document disponible · ' + q.title, [q.by, ...family(d, q.k, q.i)])
      break
    }
    case 'book': {
      const [k, i] = mine(a.k, a.i), w = findUser(d, a.with)
      if (!w || ![2, 3].includes(w.role) || w.dev) fail('Choisissez un enseignant ou l’administration.')
      const date = isoDate(a.date), time = clock(a.time)
      if (date < today) fail('Choisissez une date à venir.')
      if (d.appointments.some(t => t.with === w.id && t.date === date && t.time === time)) fail('Ce créneau est déjà réservé. Choisissez une autre heure.', 409)
      d.appointments.push({ k, i, by: me.id, with: w.id, date, time, subject: text(a.subject) })
      notify(d, 'Demande de rendez-vous · ' + me.name, [w.id])
      break
    }
    case 'approve': {
      const t = d.appointments[index(d.appointments, a.i)]
      if (r === 2 && t.with !== me.id) fail('Ce rendez-vous ne vous concerne pas.', 403)
      t.ok = true
      notify(d, 'Rendez-vous confirmé · ' + t.date + ' à ' + t.time, [t.by])
      break
    }
    case 'pay': {
      const [k, i] = mine(a.k, a.i), amount = d.amounts[k] || 0
      if (!amount) fail('Aucun frais n’est défini pour cette classe.')
      const month = today.slice(0, 7)
      if (d.payments.some(p => p.k === k && p.i === i && p.month === month)) fail('Ce mois est déjà réglé.', 409)
      d.payments.push({ k, i, month, amount, date: today, by: me.id })
      notify(d, 'Paiement · ' + d.students[k][i] + ' · ' + amount + ' DT', r === 3 ? family(d, k, i) : admins(), me.id)
      break
    }
    case 'addNews': {
      const title = text(a.title)
      d.news.unshift({ title, body: text(a.text, 1200), date: today, by: me.id })
      notify(d, title, d.users.map(u => u.id), me.id)
      break
    }
    case 'school':
      d.school = { name: text(a.name, 60), city: text(a.city, 40, false), year: text(a.year, 20, false) }
      break
    case 'addClass': {
      if (d.classes.length >= 60) fail('Nombre maximal de classes atteint.', 409)
      const name = text(a.name, 30)
      if (d.classes.includes(name)) fail('Cette classe existe déjà.', 409)
      d.classes.push(name); d.students.push([]); d.grades.push([]); d.amounts.push(0)
      d.schedule.push(days.map(() => Array(6).fill(-1)))
      break
    }
    case 'classSettings': {
      const k = index(d.classes, a.k), name = text(a.name, 30)
      if (d.classes.some((c, j) => c === name && j !== k)) fail('Cette classe existe déjà.', 409)
      const amount = Number(a.amount || 0)
      if (!Number.isFinite(amount) || amount < 0 || amount > 100000) fail('Montant invalide.')
      d.classes[k] = name
      d.amounts[k] = Math.round(amount * 1000) / 1000
      break
    }
    case 'addStudent': {
      const k = index(d.classes, a.k)
      if (d.students[k].length >= 80) fail('Classe complète.', 409)
      d.students[k].push(text(a.name, 60))
      break
    }
    case 'schedule': {
      const k = index(d.classes, a.k), day = index(days, a.day)
      d.schedule[k][day] = Array.from({ length: 6 }, (_, h) => { const s = Number(a.slots?.[h] ?? -1); return s === -1 ? -1 : index(subjects, s) })
      notify(d, 'Emploi du temps modifié · ' + d.classes[k], [...classFamilies(d, k), ...d.users.filter(u => u.role === 2 && (u.classes || []).includes(k)).map(u => u.id)])
      break
    }
    case 'lunch': d.lunch = days.slice(0, 5).map((_, h) => text(a.menu?.[h], 120, false)); break
    case 'addClub': {
      if (d.clubList.length >= 40) fail('Trop d’activités.', 409)
      d.clubList.push({ id: ++d.seq, name: text(a.name, 40), when: text(a.when, 60, false) })
      break
    }
    case 'removeClub': {
      const id = Number(a.club)
      if (!d.clubList.some(c => c.id === id)) fail('Activité introuvable.')
      d.clubList = d.clubList.filter(c => c.id !== id)
      Object.values(d.clubs).forEach(reg => { delete reg[id] })
      break
    }
    case 'transport': {
      const stops = (Array.isArray(a.stops) ? a.stops : []).slice(0, 20).map(s => ({ name: text(s?.name, 60), am: text(s?.am, 5, false), pm: text(s?.pm, 5, false) }))
      d.transport = { line: text(a.line, 60, false), stops }
      break
    }
    case 'exam': {
      const k = teaches(a.k), topic = text(a.topic)
      const s = r === 2 ? me.subject : index(subjects, a.s ?? 0)
      d.exams.push({ k, s, date: isoDate(a.date), time: clock(a.time), topic, by: me.id })
      notify(d, 'Évaluation · ' + subjects[s] + ' · ' + d.classes[k], classFamilies(d, k))
      break
    }
    case 'remark': {
      const k = teaches(a.k), i = index(d.students[k], a.i)
      d.remarks.unshift({ k, id: i, by: me.id, text: text(a.text, 600), date: today })
      notify(d, 'Observation · ' + d.students[k][i], family(d, k, i))
      break
    }
    case 'call': {
      const k = teaches(a.k), states = ['Présent', 'Absent', 'En retard']
      const s = r === 2 ? me.subject : null
      d.students[k].forEach((n, h) => {
        const state = a.states?.[h]
        if (!states.includes(state)) fail('Appel incomplet.')
        const t = d.attendance.find(q => q.id === h && q.k === k && q.date === today && q.s === s)
        if ((t?.state || 'Présent') === state) return
        if (t) Object.assign(t, { state, reason: '', valid: false })
        else d.attendance.push({ k, id: h, s, date: today, state, reason: '' })
        if (state !== 'Présent') notify(d, n + ' · ' + state, family(d, k, h))
      })
      break
    }
    case 'addTask': {
      const k = teaches(a.k), title = text(a.title)
      d.tasks.unshift({ k, s: me.subject, title, date: isoDate(a.date), desc: text(a.text, 1200), by: me.id, done: {} })
      notify(d, 'Nouveau devoir · ' + subjects[me.subject] + ' · ' + title, classFamilies(d, k))
      break
    }
    case 'grade': {
      const k = teaches(a.k)
      const values = d.students[k].map((_, h) => mark(a.values?.[h]))
      if (values.every(v => v === null)) fail('Saisissez au moins une note.')
      const g = { s: me.subject, date: today, label: text(a.label), values, by: me.id }
      if (a.i === undefined || a.i === null) d.grades[k].unshift(g)
      else {
        const i = index(d.grades[k], a.i)
        if (d.grades[k][i].s !== me.subject) fail('Vous ne pouvez modifier que les notes de votre matière.', 403)
        d.grades[k][i] = g
      }
      notify(d, 'Notes publiées · ' + subjects[me.subject] + ' · ' + d.classes[k], classFamilies(d, k))
      break
    }
    case 'addUser': {
      const role = int(a.role, 0, 3), username = String(a.username || '').trim().toLowerCase()
      if (!USERNAME.test(username) || username === 'admin') fail('Identifiant invalide : 3 à 40 caractères (lettres, chiffres, . _ -). « admin » est réservé.')
      if (d.users.some(u => u.username === username)) fail('Cet identifiant est déjà utilisé.', 409)
      if (!/^[a-z0-9]{6,32}$/.test(String(a.id))) fail('Identifiant interne invalide.')
      if (d.users.length >= 5000) fail('Nombre maximal de comptes atteint.', 409)
      const name = text(a.name, 60)
      d.users.push({ id: a.id, role, name, username, ...links(d, role, { ...a, name }) })
      break
    }
    case 'updateUser': {
      const u = d.users.find(x => x.id === a.id) || fail('Compte introuvable.', 404)
      const name = text(a.name, 60)
      Object.assign(u, { name }, links(d, u.role, { ...a, id: u.id, name }))
      break
    }
    case 'removeUser': {
      if (a.id === me.id) fail('Vous ne pouvez pas supprimer votre propre compte.')
      if (!d.users.some(x => x.id === a.id)) fail('Compte introuvable.', 404)
      d.users = d.users.filter(x => x.id !== a.id)
      break
    }
  }
  return d
}
