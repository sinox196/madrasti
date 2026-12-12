import './styles.css'
import { ic, box } from './icons.js'
import { logo, face, scene } from './art.js'
import { publicSchool, getState, getSession, commit, onChange, connect, status, login, logout, changePassword, listAccounts, admin, synced } from './sync.js'
import { setupNative, isNative } from './native.js'
import { roles, roleShort, subjects, color, icon, days, times, end, documentTypes, MIN_PASSWORD, DEFAULT_SCHOOL } from '../../shared/constants.js'
import { DEV_USER, findUser, skey, hasChild, childrenOf, teachersOf, isoDay, addDays, weekday, clockNow } from '../../shared/model.js'

const $ = s => document.querySelector(s), root = $('#root'), dlg = $('#modal'), drawer = $('#drawer')
const esc = v => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')

// ---- UI state -------------------------------------------------------------
// r: role · k: class · si: student (parent/élève) · kc: selected child (parent)
let d = getState(), r = 0, k = 0, si = 0, kc = 0, page = 'home', day = 0, filter = 0, timer, chatWith = null, accountFilter = -1, credStatus = {}
const me = () => { const s = getSession()?.user; return s?.dev ? DEV_USER : s ? findUser(d, s.id) : null }
const isDev = () => !!getSession()?.user.dev
const act = action => { d = commit(action, { uid: me().id }); return d }

// ---- Dates ----------------------------------------------------------------
const today = () => isoDay()
const fmt = (iso, opts = { day: 'numeric', month: 'short' }) => iso ? new Date(iso + 'T12:00:00Z').toLocaleDateString('fr-FR', { timeZone: 'UTC', ...opts }) : ''
const monday = () => { const t = today(), w = weekday(t); return w === 6 ? addDays(t, 1) : addDays(t, -w) }
const dayDate = j => addDays(monday(), j)
const thisMonth = () => today().slice(0, 7)
const due = t => t.date === today() ? 'Aujourd’hui' : t.date === addDays(today(), 1) ? 'Demain' : fmt(t.date)
const longToday = () => { const s = fmt(today(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); return s.charAt(0).toUpperCase() + s.slice(1) }

// ---- Helpers --------------------------------------------------------------
const menu = { home: ['Accueil', 'home'], plan: ['Emploi du temps', 'calendar'], tasks: ['Devoirs', 'tasks'], grades: ['Notes', 'chart'], att: ['Assiduité', 'person'], msg: ['Messagerie', 'chat'], news: ['Annonces', 'meg'], fees: ['Paiements', 'wallet'], docs: ['Documents', 'file'], meet: ['Rendez-vous', 'clock'], people: ['Classes et élèves', 'users'], staff: ['Enseignants', 'cap'], accounts: ['Comptes', 'person'], more: ['Plus', 'more'], exams: ['Examens', 'pen'], reports: ['Bulletins', 'cap'], behavior: ['Comportement', 'heart'], complaints: ['Réclamations', 'meg'], transport: ['Transport', 'bus'], lunch: ['Cantine', 'lunch'], clubs: ['Activités', 'star'], bills: ['Factures et historique', 'ticket'], requests: ['Demandes', 'folder'], settings: ['Paramètres', 'settings'] }
const btn = (action, label, cls = 'btn') => `<button type="button" class="${cls}" data-a="${action}">${label}</button>`
const pill = (s, c = 'purple') => `<span class="pill ${c}">${s}</span>`
const txt = (a, b = '') => `<span class="grow"><strong>${a}</strong>${b ? `<span class="sub">${b}</span>` : ''}</span>`
const row = (ico, title, sub = '', end = '', action = '') => action ? btn(action, ico + txt(title, sub) + end, 'row') : `<div class="row">${ico + txt(title, sub) + end}</div>`
const panel = (title, body, link = '') => `<section class="panel">${title ? `<div class="heading between wrap"><h2>${title}</h2>${link}</div>` : ''}${body}</section>`
const empty = (t, cta = '') => `<div class="empty">${t}${cta ? `<div class="mid" style="margin-top:14px">${cta}</div>` : ''}</div>`
const see = (p, t = 'Tout voir') => btn('go:' + p, t, 'link')
const add = (a, t) => btn(a, ic('plus', 18) + t)
const tabs = (arr, val, a, cls = '') => `<div class="tabs ${cls}">${arr.map((t, i) => btn(a + ':' + i, t, i === val ? 'on' : '')).join('')}</div>`
const info = () => ({ ...DEFAULT_SCHOOL, ...d.school })
const schoolName = () => esc(info().name)
const schoolLine = () => [info().city, info().year].filter(Boolean).map(esc).join(' · ')
const school = () => `<div class="school line">${box('school')}${txt(schoolName(), schoolLine())}</div>`
const cn = j => esc(d.classes[j])
const sn = (g, i) => esc(d.students[g]?.[i])
const un = id => esc(findUser(d, id)?.name || 'Compte supprimé')
const first = name => esc(String(name).split(' ')[0])
const avatar = (u, s = 44) => face(u?.role ?? 0, s)
const pupil = () => sn(k, si)
const kids = () => childrenOf(me()).filter(c => d.students[c.k]?.[c.i] !== undefined)
const myClasses = () => r === 2 ? (me().classes || []).filter(j => j < d.classes.length) : d.classes.map((_, j) => j)
const admins = () => d.users.filter(u => u.role === 3)
const paid = (g, i) => d.payments.some(p => p.k === g && p.i === i && p.month === thisMonth())
const unreadMsgs = () => d.messages.filter(m => m.to === me().id && !m.seen).length
const pending = () => d.requests.filter(q => !q.ready).length + d.complaints.filter(q => !q.reply).length + d.appointments.filter(a => !a.ok && findUser(d, a.with)?.role === 3).length + d.attendance.filter(a => a.state !== 'Présent' && a.reason && !a.valid).length
const teacherFor = (g, s) => teachersOf(d, g).find(u => u.subject === s)

// Keep the selected class / student valid for the signed-in account.
function fix () {
  if (r === 0) { const c = kids(); kc = Math.min(kc, Math.max(0, c.length - 1)); if (c[kc]) ({ k, i: si } = c[kc]) } else if (r === 1) { k = me().k ?? 0; si = me().i ?? 0 } else { const cl = myClasses(); if (!cl.includes(k)) k = cl[0] ?? 0 }
}
// Is there a class (and for families, a student) to show?
const ready = () => r < 2 ? d.students[k]?.[si] !== undefined && (r === 1 || kids().length > 0) : myClasses().includes(k) && d.classes[k] !== undefined
function notReady () {
  if (r === 0) return empty('Aucun enfant n’est encore lié à votre compte.<br>L’administration peut l’ajouter depuis la rubrique Comptes.')
  if (r === 1) return empty('Votre compte n’est lié à aucune classe. Contactez l’administration.')
  if (r === 2) return empty('Aucune classe ne vous est encore attribuée.<br>L’administration peut vous en attribuer depuis la rubrique Comptes.')
  return empty('Aucune classe pour le moment.', btn('addClass', ic('plus', 18) + 'Créer une classe'))
}
const ownTasks = () => d.tasks.filter(t => t.k === k && (r !== 2 || t.s === me().subject))
const isDone = t => !!t.done?.[skey(k, si)]
const abs = () => d.attendance.filter(a => a.k === k && (r > 1 || a.id === si) && a.state !== 'Présent')
const avg = () => { const v = (d.grades[k] || []).map(g => g.values[si]).filter(x => x != null); return v.length ? (v.reduce((s, x) => s + x, 0) / v.length).toFixed(1).replace('.', ',') : '–' }
const ribbon = (i, a, b) => `<div class="ribbon">${box(i)}${txt(a, b)}</div>`

// ---- Navigation -----------------------------------------------------------
const mainNav = () => [['home', 'plan', 'grades', 'tasks', 'msg'], ['home', 'plan', 'tasks', 'grades', 'msg'], ['home', 'people', 'att', 'grades', 'msg'], ['home', 'accounts', 'people', 'requests', 'msg']][r]
const sections = () => [
  ['Général', ['home', 'news']],
  [r === 3 ? 'Administration' : 'Scolarité', [...(r === 3 ? ['accounts', 'people', 'staff'] : r === 2 ? ['people'] : []), 'plan', ...(r !== 3 ? ['tasks'] : []), 'exams']],
  ['Suivi', [...(r !== 3 ? ['grades'] : []), ...(r < 2 ? ['reports'] : []), 'att', 'behavior']],
  ['Communication', ['msg', ...(r !== 1 ? ['meet'] : []), ...([0, 3].includes(r) ? ['complaints'] : [])]],
  ...([0, 3].includes(r) ? [['Finances', ['fees', 'bills']]] : []),
  ['Vie scolaire', ['docs', ...(r === 3 ? ['requests'] : []), 'transport', 'lunch', 'clubs']],
  ['Compte', ['settings']]
]
const routes = () => sections().flatMap(g => g[1])
const labelFor = (p, short = false) => (short ? { plan: 'Planning', msg: 'Messages', att: 'Appel', people: 'Classes', fees: 'Finances', accounts: 'Comptes' }[p] : { att: r === 2 ? 'Appel et assiduité' : 'Absences et retards', people: r === 2 ? 'Mes classes' : 'Classes et élèves', news: 'Actualités' }[p]) || menu[p][0]
const mobileQuery = matchMedia('(max-width:759px)'), tabletQuery = matchMedia('(min-width:760px) and (max-width:1030px)')
let slim = tabletQuery.matches

function iconButton (a, i, title, cls = 'circle') { return `<button type="button" data-a="${a}" aria-label="${title}" title="${title}" class="${cls}">${ic(i, 22)}</button>` }
function nav (p, m = false) {
  const label = labelFor(p, m), n = p === 'msg' ? unreadMsgs() : p === 'requests' ? pending() : 0
  return `<button type="button" class="${m ? 'tabbtn' : 'nav'} ${page === p ? 'on' : ''}" ${page === p ? 'aria-current="page"' : ''} data-a="go:${p}" aria-label="${label}${n ? ', ' + n + ' en attente' : ''}" title="${label}">${ic(menu[p][1], m ? 23 : 20)}<span>${label}</span>${n ? `<span class="count">${n}</span>` : ''}</button>`
}
const links = () => sections().map(([name, pages]) => `<section class="navgroup"><div class="cap">${name}</div>${pages.map(p => nav(p)).join('')}</section>`).join('') + '<p class="empty noresults" hidden>Aucune rubrique trouvée.</p>'
const searchBar = () => `<label class="find">${ic('search', 19)}<input aria-label="Rechercher une rubrique" placeholder="Rechercher une rubrique" type="search" autocomplete="off"></label>`

function render () {
  if (page === 'signedout') return
  const u = me()
  if (!u) { root.innerHTML = `<div class="choices">${logo}<p class="empty">Chargement…</p></div>`; return }
  r = u.role
  fix()
  document.title = 'Madrasti · ' + info().name
  const pos = $('.railscroll')?.scrollTop || 0
  const label = r === 3 ? 'Administration' : 'Espace ' + roles[r].toLowerCase()
  document.body.classList.toggle('slim', slim && !mobileQuery.matches)
  const unread = d.read[u.id] === false && !d.silent[u.id]
  root.innerHTML = `<aside class="rail"><div class="railhead">${logo}</div><nav aria-label="Rubriques" class="railscroll">${links()}</nav>${school()}</aside>
<main><header class="top"><div class="inner between"><div class="line leading">${iconButton('drawer', 'menu', mobileQuery.matches ? 'Ouvrir le menu' : slim ? 'Développer le menu' : 'Réduire le menu', 'circle hamburger')}<div class="phoneLogo">${logo}</div>${btn('roles', label + ic('down', 17), 'switch wide')}</div><div class="line tools">${btn('search', ic('search', 18) + '<span>Rechercher</span><kbd>Ctrl K</kbd>', 'finder wide')}${iconButton('alerts', 'bell', 'Notifications', `circle alarm ${unread ? 'unread' : ''}`)}<div class="split wide"></div>${btn('roles', avatar(u, 38) + `<span class="wide">${esc(u.name)}</span><span class="roleSmall">${roleShort[r]}</span>` + ic('down', 16), 'profile')}</div></div></header>
<div class="body stack">${page === 'home' ? dashboard() : detail()}</div></main><nav aria-label="Accès rapide" class="bottom">${mainNav().map(p => nav(p, true)).join('')}</nav>`
  const rail = $('.railscroll'); rail.scrollTop = pos
  const current = rail.querySelector('.on')
  if (current && !mobileQuery.matches) { const b = current.getBoundingClientRect(), v = rail.getBoundingClientRect(); if (b.top < v.top || b.bottom > v.bottom) rail.scrollTop += b.top - v.top - v.height * 0.38 }
}

function openDrawer (search = false) {
  drawer.innerHTML = `<div class="drawerhead between">${logo}${iconButton('closeDrawer', 'x', 'Fermer le menu')}</div><div class="drawerbody">${btn('roles', avatar(me(), 40) + txt(esc(me().name), roles[r] + ' · ' + schoolName()) + ic('swap', 19), 'line identity')}${searchBar()}<nav aria-label="Menu des rubriques">${links()}</nav></div>`
  drawer.showModal(); $('.drawerbody').scrollTop = 0; if (search) drawer.querySelector('input').focus()
}
function adapt () { slim = tabletQuery.matches; drawer.close(); render() }
mobileQuery.addEventListener('change', adapt); tabletQuery.addEventListener('change', adapt)
drawer.addEventListener('click', e => { if (e.target === drawer && e.clientX >= drawer.getBoundingClientRect().right) drawer.close() })
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !dlg.open && page !== 'signedout') { e.preventDefault(); if (!drawer.open) openDrawer(true); else drawer.querySelector('input').focus() } })
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()
const keywords = { transport: 'bus trajet', att: 'assiduité présence appel', docs: 'attestation certificat demandes', news: 'annonces', fees: 'frais scolarité', plan: 'planning horaire', msg: 'messages contact', settings: 'profil mot de passe déconnexion établissement', lunch: 'repas menu', accounts: 'utilisateurs profils parents élèves professeurs', people: 'classes élèves inscription' }
document.addEventListener('input', e => {
  if (e.target.type !== 'search') return
  const q = norm(e.target.value); let found = 0
  drawer.querySelectorAll('.navgroup').forEach(g => {
    let any = 0
    g.querySelectorAll('button').forEach(b => { const key = b.dataset.a.split(':')[1]; b.hidden = !norm(g.querySelector('.cap').textContent + ' ' + b.textContent + ' ' + (keywords[key] || '')).includes(q); if (!b.hidden) any++ })
    g.hidden = !any; found += any
  })
  drawer.querySelector('.noresults').hidden = !!found; $('.drawerbody').scrollTop = 0
})

// ---- Home -----------------------------------------------------------------
function hero () {
  const u = me()
  let pick = ''
  if (r === 0 && kids().length) pick = btn('kids', face(1, 33) + `<span class="childname">${pupil()} <small><span class="dot"> · </span>${cn(k)}</small></span>` + (kids().length > 1 ? ic('down', 16) : ''), 'child line')
  else if (r === 1 && ready()) pick = btn('go:plan', ic('cap') + 'Classe ' + cn(k), 'child line')
  else if (r === 2 && ready()) pick = btn('kids', ic('school') + subjects[u.subject] + ' · ' + cn(k) + (myClasses().length > 1 ? ic('down', 16) : ''), 'child line')
  else if (r === 3) pick = btn('go:people', ic('school') + schoolName(), 'child line')
  return `<section class="hero">${scene}<div><div class="line date">${ic('calendar', 17)}${longToday()}</div><h1>Bonjour, ${first(u.name)} !</h1>${pick}</div></section>`
}

function setup () {
  const steps = [
    [info().name !== DEFAULT_SCHOOL.name, 'Nommer l’établissement', 'Nom, ville et année scolaire', 'schoolForm', 'school'],
    [d.classes.length > 0, 'Créer les classes', d.classes.length + ' classe(s)', 'addClass', 'users'],
    [d.students.flat().length > 0, 'Inscrire les élèves', d.students.flat().length + ' élève(s)', d.classes.length ? 'go:people' : 'addClass', 'person'],
    [d.users.some(u => u.id !== me().id), 'Créer les comptes', 'Parents, élèves, professeurs et administration', 'newAccount', 'cap']
  ]
  if (steps.every(s => s[0])) return ''
  return panel('Premiers pas', steps.map(([done, t, sub, a, i], j) => row(box(done ? 'check' : i, done ? 'green' : color(j)), t, sub, pill(done ? 'Fait' : 'À faire', done ? 'green' : 'orange'), a)).join(''))
}

const statTiles = stats => `<div class="stats">${stats.map(([v, t, i, c, p, u]) => btn('go:' + p, box(i, c, 25) + `<span><b class="value">${v}${u ? `<small>${u}</small>` : ''}</b><span class="sub">${t}</span></span>`, 'stat line')).join('')}</div>`
function dashboard () {
  const u = me()
  const news = panel('Annonces de l’école', newsList(2) || empty('Aucune annonce pour le moment.'), d.news.length ? see('news', 'Voir tout') : '')
  if (r === 3) {
    const students = d.students.flat().length
    const unpaid = d.students.reduce((s, list, g) => s + list.reduce((t, _, i) => t + (paid(g, i) ? 0 : d.amounts[g] || 0), 0), 0)
    const stats = [[students, 'Élèves', 'users', 'purple', 'people'], [d.users.filter(x => x.role === 2).length, 'Enseignants', 'cap', 'blue', 'staff'], [d.attendance.filter(a => a.state === 'Absent' && a.date === today()).length, 'Absents du jour', 'person', 'orange', 'att'], [Math.round(unpaid), 'À encaisser', 'wallet', 'rose', 'fees', 'DT']]
    const quick = panel('Actions rapides', [['newAccount', 'Créer un compte', 'person'], ['addClass', 'Créer une classe', 'users'], ['addNews', 'Publier une annonce', 'meg']].map(([a, t, i], j) => row(box(i, color(j)), t, '', '', a)).join(''))
    const follow = panel('Suivi administratif', row(box('folder', 'blue'), 'Toutes les demandes', pending() + ' en attente', '', 'go:requests') + row(box('clock', 'orange'), 'Rendez-vous', d.appointments.filter(a => !a.ok).length + ' à confirmer', '', 'go:meet') + row(box('person', 'green'), 'Comptes', d.users.length + ' compte(s)', '', 'go:accounts'))
    return hero() + setup() + statTiles(stats) + `<div class="cols">${quick + follow}</div>` + news
  }
  if (!ready()) return hero() + panel('', notReady()) + news
  let stats
  if (r === 2) {
    const g = d.grades[k].filter(x => x.s === u.subject).length, t = ownTasks().length
    stats = [[d.students[k].length, 'Mes élèves', 'users', 'purple', 'people'], [abs().filter(a => a.date === today()).length, 'Absences du jour', 'person', 'orange', 'att'], [g, g === 1 ? 'Évaluation' : 'Évaluations', 'chart', 'green', 'grades'], [t, t === 1 ? 'Devoir publié' : 'Devoirs publiés', 'tasks', 'rose', 'tasks']]
  } else {
    const todo = ownTasks().filter(t => !isDone(t)).length, na = abs().filter(a => a.state === 'Absent').length
    stats = [[d.private[u.id] ? '•••' : avg(), 'Moyenne', 'chart', 'purple', 'grades', '/20'], [todo, 'Devoirs à faire', 'tasks', 'orange', 'tasks'], [na, na > 1 ? 'Absences' : 'Absence', 'person', 'green', 'att'], r === 0 ? [d.amounts[k] && !paid(k, si) ? d.amounts[k] : 0, 'À payer', 'wallet', 'rose', 'fees', 'DT'] : [weekday(today()) < 6 ? lessons(weekday(today())).length : 0, 'Cours du jour', 'book', 'blue', 'plan']]
  }
  const quick = panel('Actions rapides', [['call', 'Faire l’appel', 'person'], ['addGrade', 'Saisir les notes', 'chart'], ['addTask', 'Donner un devoir', 'tasks']].map(([a, t, i], j) => row(box(i, color(j)), t, '', '', a)).join(''))
  const w = weekday(today())
  const left = panel(r === 2 ? 'Mes cours du jour' : 'Cours du jour', w < 6 ? planList(w, true) : empty('Pas de cours aujourd’hui.'), see('plan', 'Voir tout'))
  const right = r === 2 ? quick : panel('Devoirs à faire', taskList(true), see('tasks', 'Voir tout'))
  return hero() + statTiles(stats) + `<div class="cols">${left + right}</div>` + news
}

const lessons = j => (d.schedule[k]?.[j] || []).map((s, i) => ({ s, i })).filter(l => l.s >= 0 && (r !== 2 || l.s === me().subject))
function planList (j, short = false) {
  const ls = lessons(j), now = clockNow(), isToday = dayDate(j) === today()
  return `<div>${(short ? ls.slice(0, 4) : ls).map(({ s, i }) => btn('lesson:' + j + ':' + i, `<span class="time">${times[i]}<small>${end[i]}</small></span><span class="track ${color(s)}"></span>` + box(icon(s), color(s)) + txt(subjects[s], (r === 2 ? esc(me().name) : esc(teacherFor(k, s)?.name || 'Enseignant à attribuer')) + ' · ' + cn(k)) + (isToday && now >= times[i] && now < end[i] ? pill('En cours', 'green') : ''), 'lesson')).join('') || empty('Aucun cours ce jour.')}</div>`
}
function taskList (short = false) {
  const list = ownTasks().filter(t => short ? !isDone(t) : r === 2 || filter === 0 || (filter === 1 ? !isDone(t) : isDone(t))).sort((a, b) => Number(isDone(a)) - Number(isDone(b)) || a.date.localeCompare(b.date))
  return `<div class="tasks">${list.slice(0, short ? 3 : 999).map(t => {
    const i = d.tasks.indexOf(t), done = r < 2 && isDone(t)
    const check = r === 2 ? box('tasks') : btn('toggle:' + i, done ? ic('check', 16) : '', 'check ' + (done ? 'done' : '')).replace('type=', `aria-label="${done ? 'Rouvrir' : 'Terminer'} le devoir de ${subjects[t.s]}" type=`)
    const tone = done ? 'green' : t.date <= addDays(today(), 1) ? 'rose' : t.date <= addDays(today(), 3) ? 'orange' : 'blue'
    return `<div class="row ${color(t.s)}">${check}${btn('task:' + i, txt(subjects[t.s], esc(t.title)) + pill(ic('clock', 13) + (done ? 'Terminé' : due(t)), tone), 'task grow')}</div>`
  }).join('') || empty('Aucun devoir dans cette liste.')}</div>`
}
const newsList = (n = 999) => d.news.slice(0, n).map((a, i) => row(box('meg', i % 2 ? 'green' : 'purple'), esc(a.title), esc(a.body.slice(0, 84)) + (a.body.length > 84 ? '…' : ''), pill(fmt(a.date), 'gray'), 'news:' + i)).join('')
const thread = id => d.messages.filter(m => (m.from === me().id && m.to === id) || (m.to === me().id && m.from === id))

// People this account can write to (plus anyone who already wrote to them).
function contacts () {
  const u = me(), others = d.users.filter(x => x.id !== u.id)
  let list
  if (r === 3) list = others
  else if (r === 2) { const cl = u.classes || []; list = others.filter(x => x.role >= 2 || (x.role === 1 && cl.includes(x.k)) || (x.role === 0 && (x.children || []).some(c => cl.includes(c.k)))) } else { const ks = kids().map(c => c.k); list = others.filter(x => x.role === 3 || (x.role === 2 && (x.classes || []).some(j => ks.includes(j)))) }
  const ids = new Set(list.map(x => x.id))
  d.messages.forEach(m => { if (m.to === u.id) ids.add(m.from) })
  const last = id => thread(id).at(-1)?.at || ''
  return [...ids].map(id => findUser(d, id)).filter(Boolean).sort((a, b) => last(b.id).localeCompare(last(a.id)) || a.name.localeCompare(b.name))
}

// ---- Pages ----------------------------------------------------------------
const needsClass = ['plan', 'tasks', 'grades', 'att', 'exams', 'behavior', 'reports']
function detail () {
  const u = me()
  const content = {
    more: () => panel('', routes().filter(p => !mainNav().includes(p)).map(p => row(box(menu[p][1]), menu[p][0], '', '', 'go:' + p)).join('') + row(box('person', 'orange'), 'Mon compte', esc(u.name) + ' · ' + roles[r], '', 'roles') + school()),
    plan: () => tabs(days.map((s, i) => s.slice(0, 3) + ' ' + fmt(dayDate(i), { day: 'numeric' })), day, 'day', 'days') + panel(days[day] + ' ' + fmt(dayDate(day), { day: 'numeric', month: 'long' }), planList(day), r === 3 ? btn('schedule', 'Modifier', 'link') : ''),
    tasks: () => (r === 2 ? add('addTask', 'Donner un devoir') : tabs(['Tous', 'À faire', 'Terminés'], filter, 'filter')) + panel('', taskList()),
    grades: () => (r === 2
      ? add('addGrade', 'Saisir les notes') + panel(subjects[u.subject] + ' · ' + cn(k), d.grades[k].map((g, i) => g.s !== u.subject ? '' : row(box(icon(g.s), color(g.s)), esc(g.label), fmt(g.date), pill('Modifier'), 'editGrade:' + i)).join('') || empty('Aucune note saisie.'))
      : panel('Moyenne', `<strong class="grade">${avg()} / 20</strong><p class="sub">Moyenne simple des évaluations publiées</p>`, isNative ? '' : btn('print', 'Imprimer', 'link')) + panel('Évaluations', d.grades[k].map(g => g.values[si] == null ? '' : row(box(icon(g.s), color(g.s)), subjects[g.s] + ' · ' + esc(g.label), fmt(g.date), `<b class="grade">${g.values[si]}<small> /20</small></b>`)).join('') || empty('Aucune note publiée.'))),
    att: () => (r === 2 || r === 3 ? btn('call', ic('person') + 'Faire l’appel du jour') : '') + panel('Absences et retards', abs().slice().reverse().map(a => row(box('clock', a.state === 'Absent' ? 'rose' : 'orange'), (r > 1 ? sn(k, a.id) + ' · ' : '') + (a.state === 'Absent' ? 'Absence' : 'Retard'), fmt(a.date) + (a.s != null ? ' · ' + subjects[a.s] : '') + (a.reason ? ' · ' + esc(a.reason) : ''), a.valid ? pill('Justifié', 'green') : a.reason ? (r === 3 ? btn('validate:' + d.attendance.indexOf(a), 'Valider', 'link') : pill('En attente', 'orange')) : r === 0 ? btn('justify:' + d.attendance.indexOf(a), 'Justifier', 'link') : pill('À justifier', 'rose'))).join('') || empty('Aucune absence ni aucun retard.')),
    msg: () => panel('Conversations', contacts().map(c => { const a = thread(c.id), n = a.filter(m => m.to === u.id && !m.seen).length; return row(avatar(c, 45), esc(c.name), roles[c.role] + ' · ' + (a.length ? esc(a.at(-1).text.slice(0, 65)) : 'Nouvelle conversation'), n ? pill(n) : ic('chat'), 'chat:' + c.id) }).join('') || empty('Aucun contact pour le moment.')),
    news: () => (r === 3 ? add('addNews', 'Publier une annonce') : '') + panel('', newsList() || empty('Aucune annonce pour le moment.')),
    fees: () => r === 3 ? feesAdmin() : panel('Scolarité · ' + fmt(today(), { month: 'long', year: 'numeric' }), kids().map(c => { const amount = d.amounts[c.k] || 0, ok = paid(c.k, c.i); return row(box('wallet', ok ? 'green' : 'rose'), sn(c.k, c.i), cn(c.k) + ' · ' + (amount ? amount + ' DT · ' + (ok ? 'Réglé' : 'À régler ce mois-ci') : 'Aucun frais défini'), amount ? pill(ok ? 'Reçu' : 'Payer', ok ? 'green' : 'purple') : '', amount ? 'pay:' + c.k + ':' + c.i : '') }).join('') || notReady()) + '<small>Paiement en ligne simulé : aucun débit réel.</small>',
    bills: () => { const list = d.payments.filter(p => r === 3 || hasChild(u, p.k, p.i)).slice().reverse().slice(0, 200); return panel('Historique des paiements', list.map(p => row(box('ticket', 'green'), sn(p.k, p.i), fmt(p.month + '-01', { month: 'long', year: 'numeric' }) + ' · ' + p.amount + ' DT', pill('Reçu', 'green'), 'receipt:' + d.payments.indexOf(p))).join('') || empty('Aucun paiement enregistré.')) },
    docs: () => (r === 0 && kids().length ? add('request', 'Demander un document') : '') + panel('Documents scolaires', d.requests.map((q, i) => r !== 3 && !(q.by === u.id || (r === 1 && q.k === u.k && q.i === u.i) || hasChild(u, q.k, q.i)) ? '' : row(box('file', 'blue'), esc(q.title), sn(q.k, q.i) + ' · ' + fmt(q.date), q.ready ? pill('Ouvrir', 'green') : r === 3 ? pill('Préparer') : pill('En attente', 'orange'), q.ready ? 'doc:' + i : r === 3 ? 'ready:' + i : '')).join('') || empty('Aucune demande de document.')),
    meet: () => (r === 0 && kids().length ? add('book', 'Demander un rendez-vous') : '') + panel('Rendez-vous', d.appointments.map((a, i) => (r === 0 && a.by !== u.id) || (r === 2 && a.with !== u.id) ? '' : row(box('calendar', 'purple'), fmt(a.date, { weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' + esc(a.time) + ' · ' + (r === 0 ? un(a.with) : un(a.by)), sn(a.k, a.i) + ' · ' + esc(a.subject) + (r === 3 ? ' · avec ' + un(a.with) : ''), a.ok ? pill('Confirmé', 'green') : r === 0 ? pill('En attente', 'orange') : btn('approve:' + i, 'Confirmer', 'link'))).join('') || empty('Aucun rendez-vous prévu.')),
    people: () => peoplePage(),
    staff: () => panel('Équipe pédagogique', d.users.filter(x => x.role === 2).map(t => row(avatar(t, 44), esc(t.name), subjects[t.subject] + ' · ' + ((t.classes || []).map(cn).join(', ') || 'Aucune classe'), pill((t.classes || []).length + ' classe(s)', 'gray'), 'staff:' + t.id)).join('') || empty('Aucun enseignant. Créez un compte Professeur.', btn('newAccount:2', ic('plus', 18) + 'Créer un compte professeur'))),
    accounts: () => accountsPage()
  }
  const showPicker = (needsClass.includes(page) || (page === 'people' && r === 2) || (page === 'fees' && r === 3)) && r !== 1 && (r === 0 ? kids().length > 1 : myClasses().length > 0)
  const chip = showPicker ? btn('kids', (r === 0 ? face(1, 27) + first(d.students[k][si]) + ' · ' : '') + cn(k) + ic('down', 16), 'chip purple') : ''
  const body = needsClass.includes(page) && !ready() ? panel('', notReady()) : content[page] ? content[page]() : extra()
  return `<div>${btn('go:home', 'Accueil', 'link back')}<div class="between wrap"><h1>${labelFor(page)}</h1>${chip}</div></div>` + body
}

function feesAdmin () {
  if (!d.classes.length) return panel('', notReady())
  const amount = d.amounts[k] || 0
  return panel(cn(k) + ' · ' + fmt(today(), { month: 'long', year: 'numeric' }), (amount ? '' : `<div class="inset between wrap"><small>Aucun frais mensuel n’est défini pour cette classe.</small>${btn('classSettings', 'Définir le montant', 'link')}</div>`) + (d.students[k].map((n, i) => { const ok = paid(k, i); return row(box('wallet', ok ? 'green' : 'rose'), esc(n), amount ? amount + ' DT · ' + (ok ? 'Réglé' : 'Non réglé') : '–', amount ? pill(ok ? 'Reçu' : 'Encaisser', ok ? 'green' : 'purple') : '', amount ? 'pay:' + k + ':' + i : '') }).join('') || empty('Aucun élève dans cette classe.'))) + '<small>« Encaisser » enregistre un paiement reçu à l’école.</small>'
}

function peoplePage () {
  if (!ready()) return panel('', notReady())
  const parents = i => d.users.filter(x => x.role === 0 && hasChild(x, k, i))
  const account = i => d.users.find(x => x.role === 1 && x.k === k && x.i === i)
  const list = d.students[k].map((n, i) => row(box('person', color(i)), esc(n), [account(i) ? 'Compte élève' : '', parents(i).length ? parents(i).length + ' parent(s)' : ''].filter(Boolean).join(' · ') || 'Aucun compte lié', pill('Fiche', 'gray'), 'student:' + i)).join('') || empty('Aucun élève dans cette classe.')
  if (r === 2) return panel('Élèves · ' + cn(k), list)
  const classTabs = `<div class="tabs">${d.classes.map((c, j) => btn('cls:' + j, esc(c), j === k ? 'on' : '')).join('')}${btn('addClass', '+ Classe', '')}</div>`
  return classTabs + `<div class="line wrap">${add('addStudent', 'Inscrire un élève')}${btn('classSettings', ic('settings', 18) + 'Paramètres de la classe', 'btn secondary')}</div>` + panel(cn(k) + ' · ' + d.students[k].length + ' élève(s)', list, `<small>${d.amounts[k] ? d.amounts[k] + ' DT / mois' : 'Frais non définis'}</small>`)
}

function accountsPage () {
  const describe = u => u.role === 0 ? ((u.children || []).map(c => sn(c.k, c.i)).join(', ') || 'Aucun enfant lié') : u.role === 1 ? (cn(u.k) || 'Aucune classe') : u.role === 2 ? subjects[u.subject] + ' · ' + ((u.classes || []).map(cn).join(', ') || 'Aucune classe') : 'Administration'
  const list = d.users.filter(u => accountFilter < 0 || u.role === accountFilter).slice().sort((a, b) => a.role - b.role || a.name.localeCompare(b.name))
  const state = u => u.id === me().id ? pill('Vous', 'gray') : credStatus[u.id] === undefined ? '' : credStatus[u.id] ? pill('Temporaire', 'orange') : pill('Actif', 'green')
  return add('newAccount', 'Créer un compte') + tabs(['Tous', 'Parents', 'Élèves', 'Profs', 'Admins'], accountFilter + 1, 'accountFilter') +
    panel(list.length + ' compte(s)', list.map(u => row(avatar(u, 44), esc(u.name), roles[u.role] + ' · ' + esc(u.username) + ' · ' + describe(u), state(u), 'account:' + u.id)).join('') || empty('Aucun compte. Créez le premier compte ci-dessus.'))
}

function extra () {
  const u = me()
  switch (page) {
    case 'exams': return (r === 2 || r === 3 ? btn('exam', ic('plus') + 'Planifier une évaluation') : '') + panel('Prochaines évaluations', d.exams.filter(t => t.k === k && t.date >= today() && (r !== 2 || t.s === u.subject)).sort((a, b) => a.date.localeCompare(b.date)).map(t => row(box(icon(t.s), color(t.s)), subjects[t.s], esc(t.topic) + ' · ' + esc(t.time), pill(due(t), 'purple'))).join('') || empty('Aucun examen prévu.'))
    case 'reports': return ribbon('cap', pupil() + ' · ' + cn(k), 'Bulletin · ' + esc(info().year)) + panel('Moyenne générale', `<div class="tally">${avg()} / 20</div><small>Moyenne simple des évaluations publiées</small>` + subjects.map((s, i) => { const v = d.grades[k].filter(g => g.s === i && g.values[si] != null).map(g => g.values[si]); return v.length ? row(box(icon(i), color(i)), s, '', pill((v.reduce((a, b) => a + b, 0) / v.length).toFixed(1).replace('.', ',') + ' /20')) : '' }).join(''), isNative ? '' : btn('print', 'Imprimer', 'link'))
    case 'behavior': return (r > 1 && d.students[k].length ? btn('remark', ic('plus') + 'Ajouter une observation') : '') + panel('Carnet de suivi', d.remarks.filter(t => t.k === k && (r > 1 || t.id === si)).map(t => row(box('heart', 'rose'), r > 1 ? sn(k, t.id) : un(t.by), esc(t.text) + ' · ' + fmt(t.date))).join('') || empty('Aucune observation.'))
    case 'complaints': return (r === 0 && kids().length ? btn('complaint', ic('plus') + 'Nouvelle réclamation') : '') + panel('Échanges avec la direction', d.complaints.map((q, h) => r === 0 && q.by !== u.id ? '' : row(box('chat', 'blue'), esc(q.title), sn(q.k, q.i) + ' · ' + fmt(q.date), pill(q.reply ? 'Répondu' : 'En attente', q.reply ? 'green' : 'orange'), 'ticket:' + h)).join('') || empty('Aucune réclamation.'))
    case 'transport': {
      const t = d.transport || { stops: [] }
      if (!t.stops.length) return panel('', empty('Aucun trajet de bus n’est configuré.', r === 3 ? btn('transportForm', 'Configurer le trajet') : ''))
      return ribbon('bus', esc(t.line || 'Bus scolaire'), schoolName()) + panel('Horaires du bus', `<ul class="route">${t.stops.map(s => `<li>${txt(esc(s.name), [s.am && esc(s.am) + ' le matin', s.pm && esc(s.pm) + ' au retour'].filter(Boolean).join(' · '))}</li>`).join('')}</ul>`, r === 3 ? btn('transportForm', 'Modifier', 'link') : '') + (r !== 3 && admins().length ? btn('chat:' + admins()[0].id, 'Contacter l’administration', 'btn secondary') : '')
    }
    case 'lunch': {
      const set = d.lunch.some(Boolean), key = skey(k, si)
      const side = h => r === 0 && kids().length && d.lunch[h] ? btn('meal:' + h, d.meals[key]?.[h] ? 'Annuler' : 'Réserver', 'link') : r === 1 ? (d.meals[key]?.[h] ? pill('Réservé', 'green') : '') : r === 3 ? pill(Object.values(d.meals).filter(a => a[h]).length + ' rés.') : ''
      return panel('Menu de la semaine', set ? days.slice(0, 5).map((dd, h) => row(box('lunch', color(h)), dd + ' ' + fmt(dayDate(h), { day: 'numeric' }), esc(d.lunch[h]) || 'Menu non communiqué', side(h))).join('') : empty('Le menu de la semaine n’est pas encore publié.'), r === 3 ? btn('lunchForm', set ? 'Modifier' : 'Publier le menu', 'link') : '')
    }
    case 'clubs': {
      const key = skey(k, si)
      return (r === 3 ? add('addClub', 'Ajouter une activité') : '') + panel('Activités de l’école', d.clubList.map((c, h) => row(box(['science', 'star', 'pen'][h % 3], color(h)), esc(c.name), esc(c.when), r === 0 && kids().length ? btn('club:' + c.id, d.clubs[key]?.[c.id] ? 'Annuler' : 'Inscrire', 'link') : r === 1 ? (d.clubs[key]?.[c.id] ? pill('Inscrit', 'green') : '') : r === 3 ? btn('removeClub:' + c.id, Object.values(d.clubs).filter(x => x[c.id]).length + ' inscrit(s) · Retirer', 'link') : '')).join('') || empty('Aucune activité pour le moment.'))
    }
    case 'requests': return panel('À traiter · ' + pending(), [['Documents', 'docs', d.requests.filter(q => !q.ready).length], ['Rendez-vous', 'meet', d.appointments.filter(q => !q.ok && findUser(d, q.with)?.role === 3).length], ['Réclamations', 'complaints', d.complaints.filter(q => !q.reply).length]].map(([title, p, n], h) => row(box(menu[p][1], color(h)), title, '', pill(n, n ? 'orange' : 'gray'), 'go:' + p)).join('') + d.classes.map((c, h) => { const n = d.attendance.filter(a => a.k === h && a.state !== 'Présent' && a.reason && !a.valid).length; return n ? row(box('person', 'rose'), 'Justificatifs · ' + esc(c), '', pill(n, 'orange'), 'checkGroup:' + h) : '' }).join(''))
    case 'settings': return panel('Mon compte', row(avatar(u, 46), esc(u.name), roles[r] + ' · ' + esc(u.username), '', 'roles') + (isDev() ? '' : row(box('settings', 'purple'), 'Mot de passe', 'Changer mon mot de passe', pill('Modifier'), 'password')) + (r === 3 ? row(box('users', 'green'), 'Comptes', 'Créer et gérer les comptes', pill('Gérer'), 'go:accounts') : '')) +
      (r === 3 ? panel('Établissement', row(box('school', 'blue'), schoolName(), schoolLine() || 'Ville et année scolaire non renseignées', pill('Modifier'), 'schoolForm')) : '') +
      panel('Préférences', row(box('bell', 'blue'), 'Notifications', 'Pastille dans l’en-tête', pill(d.silent[u.id] ? 'Masquée' : 'Visible', d.silent[u.id] ? 'gray' : 'green'), 'silent') + (r < 2 ? row(box('person', 'green'), 'Masquer la moyenne', 'Sur l’écran d’accueil', pill(d.private[u.id] ? 'Oui' : 'Non'), 'privacy') : '')) +
      panel('', row(box('signout', 'rose'), 'Déconnexion', 'Se déconnecter de cet appareil', '', 'signout')) + syncPanel()
  }
  return ''
}
function syncPanel () {
  const s = status()
  return panel('Synchronisation', row(box('swap', s.online ? 'green' : 'orange'), s.online ? 'Connecté à l’école' : 'Hors ligne', s.pending ? s.pending + ' modification(s) en attente d’envoi' : 'Toutes les modifications sont enregistrées', pill(s.online ? 'En ligne' : 'Hors ligne', s.online ? 'green' : 'orange')))
}

// ---- Sign-in ----------------------------------------------------------------
function signedOut (message = '') {
  close(); drawer.close(); page = 'signedout'; document.body.classList.remove('slim'); $('.sync').hidden = true
  root.innerHTML = `<div class="choices">${logo}<section class="panel"><form data-form="login" class="stack" novalidate>
<div><h2>Connexion</h2><span class="sub">Choisissez votre profil, puis saisissez votre identifiant et votre mot de passe.</span></div>
<div class="profiles">${roleShort.map((t, h) => btn('pick:' + h, face(h, 34) + `<span>${t}</span>`, 'pick').replace('type=', `aria-label="${roles[h]}" type=`)).join('')}</div>
<label>Identifiant<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="60" required></label>
<label>Mot de passe<input name="password" type="password" autocomplete="current-password" maxlength="128" required></label>
<p class="error" role="alert"${message ? '' : ' hidden'}>${esc(message)}</p>
<button class="btn">Se connecter</button></form></section>
<p class="empty"><span class="schoolname"></span><small>Pas encore de compte ? Demandez-le à l’administration de l’école.</small></p></div>`
  window.scrollTo(0, 0)
  document.title = 'Madrasti'
  publicSchool().then(sc => { const el = root.querySelector('.schoolname'); if (el && sc?.name) el.innerHTML = esc([sc.name, sc.city].filter(Boolean).join(' · ')) + '<br>' }).catch(() => {})
}

// After an administrator sets a temporary password, the user picks their own.
function mustChange () {
  close(); drawer.close(); page = 'signedout'; document.body.classList.remove('slim'); $('.sync').hidden = true
  root.innerHTML = `<div class="choices">${logo}<section class="panel">${passwordForm('firstPassword', true)}</section></div>`
}
const passwordForm = (name, firstTime = false) => `<form data-form="${name}" class="stack">
${firstTime ? `<div><h2>Bienvenue, ${first(getSession()?.user.name || '')} !</h2><span class="sub">Choisissez votre mot de passe personnel pour continuer.</span></div>` : ''}
<input type="text" name="username" value="${esc(getSession()?.user.username || '')}" autocomplete="username" hidden>
<label>${firstTime ? 'Mot de passe temporaire' : 'Mot de passe actuel'}<input name="current" type="password" autocomplete="current-password" required maxlength="128"></label>
<label>Nouveau mot de passe<input name="next" type="password" autocomplete="new-password" required minlength="${MIN_PASSWORD}" maxlength="128"></label>
<label>Confirmer le nouveau mot de passe<input name="again" type="password" autocomplete="new-password" required minlength="${MIN_PASSWORD}" maxlength="128"></label>
<small>Au moins ${MIN_PASSWORD} caractères.</small><p class="error" role="alert" hidden></p>
<button class="btn">${firstTime ? 'Continuer' : 'Changer le mot de passe'}</button>${firstTime ? btn('signout', 'Se déconnecter', 'link mid') : ''}</form>`
const suggest = () => { const a = 'abcdefghjkmnpqrstuvwxyz23456789', v = crypto.getRandomValues(new Uint8Array(10)); return [...v].map(x => a[x % a.length]).join('') }

function enter () {
  const user = getSession()?.user
  if (!user) return signedOut()
  r = user.role; k = 0; si = 0; kc = 0; accountFilter = -1; credStatus = {}
  if (user.mustChange) return mustChange()
  d = getState(); page = 'home'; render(); window.scrollTo(0, 0)
  if (user.role === 3) loadStatus()
  connect()
}

// ---- Dialogs --------------------------------------------------------------
function toast (t) { const el = $('.toast'); el.textContent = t; el.hidden = false; clearTimeout(timer); timer = setTimeout(() => { el.hidden = true }, 2550) }
function close () { chatWith = null; if (dlg.open) dlg.close() }
function update (t) { close(); render(); if (t) toast(t) }
function go (p) { if (!routes().includes(p) && p !== 'more') return; page = p; day = p === 'plan' && weekday(today()) < 6 ? weekday(today()) : 0; filter = 0; if (p === 'accounts') loadStatus(); update(); window.scrollTo(0, 0) }
function loadStatus () { listAccounts().then(list => { credStatus = Object.fromEntries(list.map(a => [a.id, a.mustChange])); if (page === 'accounts') render() }).catch(() => {}) }
function modal (title, body) {
  dlg.innerHTML = `<div class="dialogtop between"><h2>${title}</h2>${btn('close', ic('x'), 'circle').replace('type=', 'aria-label="Fermer" type=')}</div><div class="inside">${body}</div>`
  if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0
}
dlg.addEventListener('click', e => { if (e.target === dlg) { const b = dlg.getBoundingClientRect(); if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) close() } })
dlg.addEventListener('close', () => { chatWith = null })
const field = (n, t, type = 'text', v = '', extras = '') => `<label>${t}<input name="${n}" type="${type}" value="${esc(v)}" maxlength="90" required ${extras}></label>`
const optional = (n, t, v = '', max = 90, extras = '') => `<label>${t}<input name="${n}" type="text" value="${esc(v)}" maxlength="${max}" data-optional ${extras}></label>`
const area = (t, n = 'text', max = 600) => `<label>${t}<textarea name="${n}" required maxlength="${max}" rows="3"></textarea></label>`
const select = (n, t, opts, v = 0) => `<label>${t}<select name="${n}">${opts.map(([val, label]) => `<option value="${esc(val)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select></label>`
const indexed = arr => arr.map((x, i) => [i, x])
const checks = (n, title, opts, chosen = []) => `<fieldset class="checks"><legend>${title}</legend>${opts.length ? opts.map(([val, label]) => `<label class="checkline"><input type="checkbox" name="${n}" value="${esc(val)}" ${chosen.includes(String(val)) ? 'checked' : ''}> ${esc(label)}</label>`).join('') : '<small>Aucun choix disponible.</small>'}</fieldset>`
function form (title, a, body, cta = 'Enregistrer') { modal(title, `<form data-form="${a}" class="stack">${body}<p class="error" role="alert" hidden></p><button class="btn">${cta}</button></form>`) }

function viewChat (id) {
  if (thread(id).some(m => m.to === me().id && !m.seen)) act({ type: 'seen', with: id })
  const draft = chatWith === id ? dlg.querySelector('textarea')?.value : ''
  render()
  const who = findUser(d, id)
  form(esc(who?.name || 'Conversation'), 'chat:' + id, `<div class="stack compact">${thread(id).map(m => `<div class="bubble ${m.from === me().id ? 'mine' : ''}">${esc(m.text)}</div>`).join('') || empty('Commencez la conversation.')}</div>` + area('Votre message'), 'Envoyer')
  chatWith = id
  if (draft) dlg.querySelector('textarea').value = draft
  dlg.scrollTop = dlg.scrollHeight
}

// ---- Account forms (administration) ------------------------------------------
const allStudents = () => d.classes.flatMap((c, g) => d.students[g].map((n, i) => [skey(g, i), c + ' · ' + n]))
function accountForm (role, u = null) {
  const common = (u ? '' : field('username', 'Identifiant de connexion', 'text', '', 'autocapitalize="none" spellcheck="false" maxlength="40" placeholder="ex. amel.trabelsi"')) +
    field('name', role === 1 ? 'Prénom et nom de l’élève' : 'Nom complet', 'text', u?.name || '', 'maxlength="60"') +
    (u ? '' : `<label>Mot de passe temporaire<input name="password" type="text" value="${suggest()}" minlength="${MIN_PASSWORD}" maxlength="128" required autocomplete="off" spellcheck="false"></label>`)
  let more = ''
  if (role === 0) more = d.students.flat().length ? checks('child', 'Enfants', allStudents(), (u?.children || []).map(c => skey(c.k, c.i))) : '<small>Aucun élève inscrit pour le moment : vous pourrez lier les enfants plus tard.</small>'
  if (role === 1) {
    if (!d.classes.length) return '<p class="empty">Créez d’abord une classe dans « Classes et élèves ».</p>'
    const free = allStudents().filter(([key]) => { const [g, i] = key.split(':').map(Number); return !d.users.some(x => x.role === 1 && x.k === g && x.i === i && x.id !== u?.id) })
    more = u ? select('student', 'Élève', free, skey(u.k, u.i)) : select('student', 'Élève', [['new', '— Nouvel élève (inscrit avec ce nom) —'], ...free], 'new') + select('k', 'Classe du nouvel élève', indexed(d.classes), k)
  }
  if (role === 2) more = select('subject', 'Matière', indexed(subjects), u?.subject ?? 0) + (d.classes.length ? checks('class', 'Classes', indexed(d.classes), (u?.classes || []).map(String)) : '<small>Aucune classe pour le moment : vous pourrez les attribuer plus tard.</small>')
  return common + more + (u ? '' : '<small>La personne choisira son propre mot de passe à la première connexion.</small>')
}
function accountPayload (role, f, v) {
  const p = { role, name: v.name }
  if (role === 0) p.children = new FormData(f).getAll('child').map(x => { const [g, i] = x.split(':').map(Number); return { k: g, i } })
  if (role === 1) { if (v.student === 'new') { p.k = +v.k } else { const [g, i] = v.student.split(':').map(Number); p.k = g; p.i = i } }
  if (role === 2) { p.subject = +v.subject; p.classes = new FormData(f).getAll('class').map(Number) }
  return p
}
const familyPicker = (n = 'child') => select(n, 'Élève', kids().map(c => [skey(c.k, c.i), d.students[c.k][c.i]]), skey(k, si))

function dispatch (action) {
  const [a, x, y] = action.split(':'), i = Number(x), j = Number(y)
  const u = me()
  switch (a) {
    case 'drawer': if (mobileQuery.matches) openDrawer(); else { slim = !slim; render() } break
    case 'search': openDrawer(true); break
    case 'closeDrawer': drawer.close(); break
    case 'signout':
      if (status().pending && page !== 'signedout') form('Se déconnecter', 'signout', `<p>${status().pending} modification(s) n’ont pas encore été envoyées et seront perdues.</p>`, 'Se déconnecter quand même')
      else { logout(); signedOut() }
      break
    case 'pick': {
      // Only selects the profile: the username stays empty for the person to type.
      const f = root.querySelector('[data-form=login]')
      f.dataset.role = i
      root.querySelectorAll('.pick').forEach((b, h) => { b.classList.toggle('on', h === i); b.setAttribute('aria-pressed', h === i) })
      f.elements.username.focus()
      break
    }
    case 'password': modal('Changer le mot de passe', passwordForm('password')); break
    case 'silent': act({ type: 'silent' }); update(); break
    case 'privacy': act({ type: 'privacy' }); update(); break
    case 'go': go(x); break
    case 'close': close(); break
    case 'print': window.print(); break
    case 'roles': modal('Mon compte', row(avatar(u, 48), esc(u.name), roles[r] + ' · ' + esc(u.username), pill(isDev() ? 'Développeur' : 'Connecté', isDev() ? 'orange' : 'green')) + (isDev() ? '' : row(box('settings'), 'Mot de passe', 'Changer mon mot de passe', '', 'password')) + (r === 3 ? row(box('users', 'green'), 'Comptes', 'Créer et gérer les comptes', '', 'go:accounts') : '') + row(box('signout', 'rose'), 'Se déconnecter', 'Pour changer de compte sur cet appareil', '', 'signout')); break
    case 'kids':
      if (r === 0) modal('Mes enfants', kids().map((c, h) => row(face(1, 44), sn(c.k, c.i), cn(c.k), h === kc ? ic('check') : '', 'kid:' + h)).join(''))
      else modal('Choisir une classe', myClasses().map(g => row(box('users'), cn(g), d.students[g].length + ' élève(s)', g === k ? ic('check') : '', 'cls:' + g)).join(''))
      break
    case 'kid': kc = i; filter = 0; update(); break
    case 'cls': k = i; filter = 0; update(); break
    case 'checkGroup': k = i; go('att'); break
    case 'alerts': {
      if (d.read[u.id] === false) act({ type: 'readAlerts' })
      render()
      const list = d.alerts.filter(t => t.to.includes(u.id)).slice(0, 20)
      modal('Notifications', (list.map(t => row(box('bell'), esc(t.title), fmt(t.date))).join('') + (unreadMsgs() ? row(box('chat', 'blue'), 'Messages non lus', unreadMsgs() + ' à consulter', '', 'go:msg') : '')) || empty('Aucune notification.'))
      break
    }
    case 'day': day = i; render(); break
    case 'filter': filter = i; render(); break
    case 'accountFilter': accountFilter = i - 1; render(); break
    case 'lesson': {
      const s = d.schedule[k][i][j], t = teacherFor(k, s)
      modal(subjects[s], `<div class="stack">${row(box('calendar'), days[i] + ' ' + fmt(dayDate(i), { day: 'numeric', month: 'long' }), times[j] + ' – ' + end[j])}${row(box('school', 'green'), cn(k), esc(t?.name || 'Enseignant à attribuer'))}${(r === 2 || r === 3) && dayDate(i) === today() ? btn('call', 'Faire l’appel du jour') : r === 3 ? btn('schedule', 'Modifier la journée') : btn('go:tasks', 'Consulter les devoirs')}</div>`)
      break
    }
    case 'schedule': form('Emploi du temps · ' + cn(k) + ' · ' + days[day], 'schedule', d.schedule[k][day].map((s, h) => select('s' + h, times[h] + ' – ' + end[h], [[-1, '—'], ...indexed(subjects)], s)).join(''), 'Publier les changements'); break
    case 'task': {
      const t = d.tasks[i]; if (!t) return
      modal(subjects[t.s], `<div class="stack">${pill(due(t), 'orange')}<h3>${esc(t.title)}</h3><p>${esc(t.desc || '')}</p><small>${un(t.by)} · ${cn(t.k)}</small>${r < 2 ? btn('toggle:' + i, isDone(t) ? 'Marquer à faire' : 'Marquer comme terminé') : pill(Object.values(t.done || {}).filter(Boolean).length + ' élève(s) ont terminé', 'gray')}</div>`)
      break
    }
    case 'toggle': act({ type: 'toggleTask', i, k, si }); update(isDone(d.tasks[i]) ? 'Devoir terminé' : 'Devoir à faire'); break
    case 'addTask':
      if (!ready()) return toast('Aucune classe ne vous est attribuée.')
      form('Nouveau devoir · ' + subjects[u.subject], 'addTask', select('k', 'Classe', myClasses().map(g => [g, d.classes[g]]), k) + field('title', 'Titre') + area('Consignes') + field('date', 'À rendre le', 'date', addDays(today(), 1), `min="${today()}"`), 'Publier le devoir')
      break
    case 'addGrade': case 'editGrade': {
      if (!ready()) return toast('Aucune classe ne vous est attribuée.')
      if (!d.students[k].length) return toast('Aucun élève dans cette classe.')
      const g = a === 'editGrade' ? d.grades[k][i] : null
      form(subjects[u.subject] + ' · ' + cn(k), action, field('label', 'Évaluation', 'text', g?.label || '') + d.students[k].map((n, h) => `<label class="between">${esc(n)}<input class="mark" type="number" inputmode="decimal" min="0" max="20" step=".25" name="g${h}" placeholder="/20" value="${g?.values[h] ?? ''}"></label>`).join('') + '<small>Laissez la case vide pour un élève non évalué.</small>', 'Publier les notes')
      break
    }
    case 'call': {
      if (!ready()) return toast(r === 3 ? 'Créez d’abord une classe.' : 'Aucune classe ne vous est attribuée.')
      if (!d.students[k].length) return toast('Aucun élève dans cette classe.')
      const s = r === 2 ? u.subject : null
      form('Appel · ' + cn(k), 'call', `<small>${r === 2 ? subjects[s] + ' · ' : ''}${longToday()}</small>` + d.students[k].map((n, h) => { const val = d.attendance.find(t => t.id === h && t.date === today() && t.k === k && t.s === s)?.state; return `<label class="between">${esc(n)}<select class="att" name="a${h}">${['Présent', 'Absent', 'En retard'].map(o => `<option ${o === val ? 'selected' : ''}>${o}</option>`).join('')}</select></label>` }).join(''), 'Valider l’appel')
      break
    }
    case 'justify': form('Justifier une absence ou un retard', action, area('Motif à transmettre à la direction'), 'Envoyer le motif'); break
    case 'validate': act({ type: 'validate', i }); update('Justification validée'); break
    case 'chat': viewChat(x); break
    case 'news': {
      const t = d.news[i]; if (!t) return
      modal('Annonce de l’école', `<div class="stack"><small>${un(t.by)} · ${fmt(t.date, { day: 'numeric', month: 'long', year: 'numeric' })}</small><h2>${esc(t.title)}</h2><p>${esc(t.body)}</p></div>`)
      break
    }
    case 'addNews': form('Nouvelle annonce', a, field('title', 'Titre') + area('Message à toute l’école', 'text', 1200), 'Publier'); break
    case 'pay': {
      if (paid(i, j)) { const p = d.payments.find(q => q.k === i && q.i === j && q.month === thisMonth()); return dispatch('receipt:' + d.payments.indexOf(p)) }
      const amount = d.amounts[i] || 0
      const head = row(box('wallet', 'green'), sn(i, j), cn(i) + ' · ' + fmt(today(), { month: 'long', year: 'numeric' }), pill(amount + ' DT'))
      form(r === 3 ? 'Encaisser un paiement' : 'Paiement simulé', 'pay:' + i + ':' + j, head + (r === 3 ? '<p>Enregistrer le paiement reçu pour ce mois.</p>' : '<p>Aucune carte bancaire requise. Ce paiement est fictif.</p>'), (r === 3 ? 'Enregistrer · ' : 'Confirmer · ') + amount + ' DT')
      break
    }
    case 'receipt': {
      const p = d.payments[i]; if (!p) return
      modal('Reçu', row(box('ticket', 'green'), sn(p.k, p.i), cn(p.k) + ' · ' + fmt(p.month + '-01', { month: 'long', year: 'numeric' }), pill(p.amount + ' DT')) + `<p>${schoolName()} · Réglé le ${fmt(p.date, { day: 'numeric', month: 'long', year: 'numeric' })}</p>`)
      break
    }
    case 'request': form('Demande de document', a, familyPicker() + select('doc', 'Type de document', indexed(documentTypes)), 'Envoyer la demande'); break
    case 'ready': act({ type: 'ready', i }); update('Document préparé'); break
    case 'doc': {
      const t = d.requests[i]; if (!t) return
      modal(esc(t.title), `<div class="stack"><h3>${[schoolName(), esc(info().city)].filter(Boolean).join(' · ')}</h3><p>La direction atteste que ${sn(t.k, t.i)} ${t.title.startsWith('Certificat') ? 'fréquente la classe de' : 'est inscrit(e) en classe de'} ${cn(t.k)} pour l’année ${esc(info().year)}.</p><small>Délivré le ${fmt(t.date, { day: 'numeric', month: 'long', year: 'numeric' })}</small></div>`)
      break
    }
    case 'book': {
      const people = [...new Map(kids().flatMap(c => teachersOf(d, c.k)).concat(admins()).map(p => [p.id, p])).values()]
      if (!people.length) return toast('Aucun enseignant ni administrateur disponible.')
      form('Demander un rendez-vous', a, familyPicker() + select('with', 'Avec', people.map(p => [p.id, p.name + ' · ' + (p.role === 2 ? subjects[p.subject] : 'Administration')]), people[0].id) + field('date', 'Date', 'date', addDays(today(), 1), `min="${today()}"`) + field('time', 'Heure', 'time', '09:00') + field('subject', 'Sujet'), 'Demander le rendez-vous')
      break
    }
    case 'approve': act({ type: 'approve', i }); update('Rendez-vous confirmé'); break
    case 'complaint': form('Réclamation', a, familyPicker() + field('title', 'Objet') + area('Message à la direction'), 'Envoyer'); break
    case 'ticket': {
      const q = d.complaints[i]; if (!q) return
      const body = `<div class="stack compact"><h3>${esc(q.title)}</h3><small>${un(q.by)} · ${sn(q.k, q.i)}</small><p>${esc(q.text)}</p>${q.reply ? `<div class="inset">${txt('Réponse de la direction', esc(q.reply))}</div>` : pill('En attente', 'orange')}</div>`
      if (r === 3 && !q.reply) form('Réclamation', action, body + area('Réponse'), 'Répondre'); else modal('Réclamation', body)
      break
    }
    case 'meal': act({ type: 'meal', k, i: si, day: i }); update(d.meals[skey(k, si)]?.[i] ? 'Repas réservé' : 'Réservation annulée'); break
    case 'club': act({ type: 'club', k, i: si, club: i }); update(d.clubs[skey(k, si)]?.[i] ? 'Inscription confirmée' : 'Inscription annulée'); break
    case 'removeClub': form('Retirer l’activité', 'removeClub:' + i, `<p>L’activité « ${esc(d.clubList.find(c => c.id === i)?.name)} » et ses inscriptions seront supprimées.</p>`, 'Retirer'); break
    case 'addClub': form('Nouvelle activité', a, field('name', 'Nom de l’activité', 'text', '', 'maxlength="40"') + optional('when', 'Jour, heure et lieu', '', 60, 'placeholder="ex. Mercredi · 14 h · Salle 2"'), 'Ajouter'); break
    case 'lunchForm': form('Menu de la semaine', 'lunch', days.slice(0, 5).map((dd, h) => optional('m' + h, dd, d.lunch[h], 120)).join(''), 'Publier le menu'); break
    case 'transportForm': {
      const t = d.transport || { line: '', stops: [] }
      form('Trajet du bus', 'transport', optional('line', 'Nom de la ligne', t.line, 60, 'placeholder="ex. Ligne 1"') + `<label>Arrêts (un par ligne : nom ; heure du matin ; heure du retour)<textarea name="stops" rows="6" maxlength="2000" placeholder="Centre-ville ; 07:05 ; 17:00">${esc(t.stops.map(s => [s.name, s.am, s.pm].join(' ; ')).join('\n'))}</textarea></label>`, 'Enregistrer')
      break
    }
    case 'exam':
      if (!ready()) return toast('Aucune classe disponible.')
      form('Nouvelle évaluation', a, select('k', 'Classe', myClasses().map(g => [g, d.classes[g]]), k) + (r === 3 ? select('s', 'Matière', indexed(subjects)) : '') + field('topic', 'Chapitre') + field('date', 'Date', 'date', addDays(today(), 7), `min="${today()}"`) + field('time', 'Heure', 'time', '08:00'), 'Publier')
      break
    case 'remark': form('Observation · ' + cn(k), a, select('student', 'Élève', indexed(d.students[k])) + area('Observation à partager'), 'Enregistrer'); break
    case 'student': {
      const parents = d.users.filter(p => p.role === 0 && hasChild(p, k, i)), acc = d.users.find(p => p.role === 1 && p.k === k && p.i === i)
      modal(sn(k, i), row(box('school'), cn(k), esc(info().year)) + row(box('person', 'blue'), 'Compte élève', acc ? esc(acc.username) : 'Aucun') + row(box('users', 'green'), 'Parents', parents.map(p => esc(p.name)).join(', ') || 'Aucun parent lié') + row(box('clock', 'orange'), 'Absences et retards', d.attendance.filter(t => t.k === k && t.id === i && t.state !== 'Présent').length + ' incident(s)') + d.grades[k].map(g => (r === 2 && g.s !== u.subject) || g.values[i] == null ? '' : row(box(icon(g.s), color(g.s)), subjects[g.s], esc(g.label), pill(g.values[i] + ' /20'))).join(''))
      break
    }
    case 'staff': {
      const t = findUser(d, x); if (!t) return
      modal(esc(t.name), row(box(icon(t.subject), color(t.subject)), subjects[t.subject], (t.classes || []).map(cn).join(' · ') || 'Aucune classe') + (t.classes || []).map(g => row(box('calendar'), cn(g), d.schedule[g].flat().filter(s => s === t.subject).length + ' cours par semaine', '', 'staffPlan:' + g)).join('') + btn('chat:' + t.id, 'Écrire un message', 'btn full'))
      break
    }
    case 'staffPlan': k = i; go('plan'); break
    case 'addClass': form('Nouvelle classe', 'addClass', field('name', 'Nom de la classe', 'text', '', 'maxlength="30" placeholder="ex. 6ᵉ A"'), 'Créer la classe'); break
    case 'classSettings': form('Paramètres · ' + cn(k), 'classSettings', field('name', 'Nom de la classe', 'text', d.classes[k], 'maxlength="30"') + `<label>Frais de scolarité mensuels (DT)<input name="amount" type="number" min="0" max="100000" step="0.001" value="${d.amounts[k] || ''}" placeholder="0" inputmode="decimal"></label>`, 'Enregistrer'); break
    case 'addStudent': form('Inscrire un élève · ' + cn(k), 'addStudent', field('name', 'Prénom et nom', 'text', '', 'maxlength="60"') + '<small>Pour lui créer un compte de connexion, utilisez ensuite la rubrique Comptes.</small>', 'Inscrire'); break
    case 'schoolForm': form('Établissement', 'school', field('name', 'Nom de l’établissement', 'text', info().name, 'maxlength="60"') + optional('city', 'Ville', info().city, 40) + optional('year', 'Année scolaire', info().year, 20), 'Enregistrer'); break
    case 'newAccount':
      if (x !== undefined) form('Nouveau compte · ' + roles[i], 'newAccount:' + i, accountForm(i), 'Créer le compte')
      else modal('Créer un compte', roles.map((t, h) => row(face(h, 44), t, ['Lié à ses enfants', 'Lié à une classe', 'Matière et classes', 'Gère l’établissement'][h], '', 'newAccount:' + h)).join(''))
      break
    case 'account': {
      const t = findUser(d, x); if (!t) return
      const self = t.id === u.id
      modal(esc(t.name), row(avatar(t, 48), roles[t.role], 'Identifiant : ' + esc(t.username)) + (credStatus[t.id] ? '<div class="inset"><small>Mot de passe temporaire : la personne ne s’est pas encore connectée.</small></div>' : '') +
        `<div class="stack compact" style="margin-top:14px">${btn('editAccount:' + t.id, 'Modifier', 'btn secondary full')}${self ? '' : btn('resetAccount:' + t.id, 'Nouveau mot de passe temporaire', 'btn secondary full') + btn('deleteAccount:' + t.id, 'Supprimer le compte', 'link mid danger')}</div>`)
      break
    }
    case 'editAccount': { const t = findUser(d, x); if (t) form('Modifier · ' + esc(t.name), 'editAccount:' + t.id, accountForm(t.role, t), 'Enregistrer'); break }
    case 'resetAccount': { const t = findUser(d, x); if (t) form('Nouveau mot de passe · ' + esc(t.name), 'resetAccount:' + t.id, `<label>Mot de passe temporaire<input name="password" type="text" value="${suggest()}" minlength="${MIN_PASSWORD}" maxlength="128" required autocomplete="off" spellcheck="false"></label><small>Ses sessions ouvertes seront fermées. Communiquez-lui ce mot de passe de façon privée.</small>`, 'Enregistrer'); break }
    case 'deleteAccount': { const t = findUser(d, x); if (t) form('Supprimer · ' + esc(t.name), 'deleteAccount:' + t.id, `<p>Le compte « ${esc(t.username)} » ne pourra plus se connecter. Les données scolaires (élève, notes, messages) sont conservées.</p>`, 'Supprimer le compte'); break }
  }
}

document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) { if (drawer.open) drawer.close(); dispatch(b.dataset.a) } })

function invalid (el, message) {
  if (!el) return toast(message)
  el.setCustomValidity(message); el.reportValidity()
  const clear = () => el.setCustomValidity('')
  el.addEventListener('input', clear, { once: true }); el.addEventListener('change', clear, { once: true })
}

// Forms that talk to the server directly (they cannot work offline).
const ONLINE = ['login', 'firstPassword', 'password', 'signout', 'newAccount', 'editAccount', 'resetAccount', 'deleteAccount']
async function online (f, a, x, v) {
  const error = f.querySelector('.error'), submit = f.querySelector('button.btn'), label = submit?.textContent
  const show = m => { if (error) { error.textContent = m; error.hidden = false } else toast(m) }
  if (error) error.hidden = true
  if (a === 'signout') { logout(); return signedOut() }
  if (a === 'login' && (!v.username.trim() || !v.password)) return show('Saisissez votre identifiant et votre mot de passe.')
  if ((a === 'password' || a === 'firstPassword') && v.next !== v.again) return show('Les deux nouveaux mots de passe ne correspondent pas.')
  if (['newAccount', 'editAccount'].includes(a) && !String(v.name || '').trim()) return show('Saisissez le nom.')
  if (submit) { submit.disabled = true; submit.textContent = 'Patientez…' }
  try {
    if (a === 'login') {
      const picked = f.dataset.role === undefined ? null : +f.dataset.role
      const user = await login(v.username.trim(), v.password)
      if (picked !== null && user.role !== picked) { logout(); return show(`Ce compte n’est pas un compte ${roles[picked]}.`) }
      return enter()
    }
    if (a === 'firstPassword') { await changePassword(v.current, v.next); toast('Mot de passe enregistré'); return enter() }
    if (a === 'password') { await changePassword(v.current, v.next); return update('Mot de passe modifié') }
    if (a === 'newAccount') {
      const role = +x, username = String(v.username || '').trim().toLowerCase(), password = String(v.password || '').trim()
      const res = await admin('', { ...accountPayload(role, f, { ...v, name: v.name.trim() }), username, password })
      d = getState(); credStatus[res.id] = true; page = 'accounts'; accountFilter = -1
      render()
      return modal('Compte créé', row(face(role, 48), esc(v.name.trim()), roles[role]) + `<div class="inset stack compact"><small>Communiquez ces informations à la personne, de façon privée :</small>${txt('Identifiant', esc(username))}${txt('Mot de passe temporaire', esc(password))}</div>` + `<div style="margin-top:14px">${btn('newAccount', 'Créer un autre compte', 'btn secondary full')}</div>`)
    }
    if (a === 'editAccount') { const t = findUser(d, x); await admin('/update', { id: x, ...accountPayload(t.role, f, { ...v, name: v.name.trim() }) }); d = getState(); return update('Compte mis à jour') }
    if (a === 'resetAccount') { await admin('/password', { id: x, password: String(v.password).trim() }); credStatus[x] = true; return update('Mot de passe temporaire enregistré') }
    if (a === 'deleteAccount') { await admin('/delete', { id: x }); d = getState(); delete credStatus[x]; return update('Compte supprimé') }
  } catch (err) {
    if (err.status === 401 && a !== 'login' && a !== 'password' && a !== 'firstPassword') return
    show(err instanceof TypeError ? 'Connexion impossible. Vérifiez votre accès à Internet.' : err.message)
  } finally {
    if (submit?.isConnected) { submit.disabled = false; submit.textContent = label }
  }
}

document.addEventListener('submit', e => {
  e.preventDefault()
  const f = e.target, [a, x, y] = f.dataset.form.split(':'), i = +x, v = Object.fromEntries(new FormData(f))
  if (ONLINE.includes(a)) return online(f, a, x, v)
  for (const el of f.querySelectorAll('textarea:not([name=stops]),input[type=text]:not([data-optional])')) if (!el.value.trim()) return invalid(el, 'Ce champ est obligatoire.')
  for (const n in v) v[n] = String(v[n]).trim()
  const child = () => v.child.split(':').map(Number)
  let ok = 'Enregistré'
  try {
    switch (a) {
      case 'exam': k = +v.k; act({ type: 'exam', k, s: +(v.s || 0), date: v.date, time: v.time, topic: v.topic }); ok = 'Évaluation publiée'; break
      case 'remark': act({ type: 'remark', k, i: +v.student, text: v.text }); ok = 'Observation enregistrée'; break
      case 'complaint': { const [g, h] = child(); act({ type: 'complaint', k: g, i: h, title: v.title, text: v.text }); ok = 'Réclamation transmise'; break }
      case 'ticket': act({ type: 'ticket', i, text: v.text }); ok = 'Réponse envoyée'; break
      case 'chat': act({ type: 'chat', to: x, text: v.text }); dlg.querySelector('textarea').value = ''; viewChat(x); return
      case 'addTask': k = +v.k; act({ type: 'addTask', k, title: v.title, date: v.date, text: v.text }); filter = 0; ok = 'Devoir publié'; break
      case 'addGrade': case 'editGrade': act({ type: 'grade', k, i: a === 'editGrade' ? i : null, label: v.label, values: d.students[k].map((_, h) => v['g' + h] === '' ? null : +v['g' + h]) }); ok = 'Notes publiées'; break
      case 'call': act({ type: 'call', k, states: d.students[k].map((_, h) => v['a' + h]) }); ok = 'Appel enregistré'; break
      case 'justify': act({ type: 'justify', i, text: v.text }); ok = 'Motif transmis à la direction'; break
      case 'schedule': act({ type: 'schedule', k, day, slots: d.schedule[k][day].map((_, h) => +v['s' + h]) }); ok = 'Emploi du temps publié'; break
      case 'addNews': act({ type: 'addNews', title: v.title, text: v.text }); ok = 'Annonce publiée'; break
      case 'pay': act({ type: 'pay', k: i, i: +y }); ok = r === 3 ? 'Paiement enregistré' : 'Paiement simulé enregistré'; break
      case 'request': { const [g, h] = child(); act({ type: 'request', k: g, i: h, doc: +v.doc }); ok = 'Demande envoyée'; break }
      case 'book': { const [g, h] = child(); act({ type: 'book', k: g, i: h, with: v.with, date: v.date, time: v.time, subject: v.subject }); ok = 'Demande envoyée'; break }
      case 'addClass': act({ type: 'addClass', name: v.name }); k = d.classes.length - 1; page = 'people'; ok = 'Classe créée'; break
      case 'classSettings': act({ type: 'classSettings', k, name: v.name, amount: v.amount || 0 }); ok = 'Classe mise à jour'; break
      case 'addStudent': act({ type: 'addStudent', k, name: v.name }); ok = 'Élève inscrit'; break
      case 'school': act({ type: 'school', name: v.name, city: v.city, year: v.year }); ok = 'Établissement mis à jour'; break
      case 'lunch': act({ type: 'lunch', menu: [0, 1, 2, 3, 4].map(h => v['m' + h]) }); ok = 'Menu publié'; break
      case 'addClub': act({ type: 'addClub', name: v.name, when: v.when }); ok = 'Activité ajoutée'; break
      case 'removeClub': act({ type: 'removeClub', club: i }); ok = 'Activité retirée'; break
      case 'transport': act({ type: 'transport', line: v.line, stops: v.stops.split('\n').map(l => l.split(/[;|]/).map(s => s.trim())).filter(p => p[0]).map(([name, am = '', pm = '']) => ({ name, am, pm })) }); ok = 'Trajet enregistré'; break
    }
  } catch (err) {
    const target = a === 'book' && err.status === 409 ? f.elements.time : null
    const box = f.querySelector('.error')
    if (!target && box) { box.textContent = err.message || 'Action impossible.'; box.hidden = false; return }
    return invalid(target, err.message || 'Action impossible.')
  }
  update(ok)
})

// ---- Sync & boot ----------------------------------------------------------
const badge = $('.sync')
onChange(ev => {
  if (ev.unauthorized) { if (page !== 'signedout') signedOut('Votre session a expiré. Veuillez vous reconnecter.'); return }
  if (page === 'signedout') return
  d = getState()
  if (!me()) { if (synced()) { logout(); signedOut('Ce compte n’existe plus.') } else render(); return }
  if (ev.rejected) { render(); toast(ev.rejected) }
  badge.hidden = ev.online || !ev.pending
  badge.textContent = ev.pending + ' modification(s) en attente · hors ligne'
  if (!ev.remote) { if (page === 'settings') render(); return }
  render()
  if (chatWith !== null && dlg.open) viewChat(chatWith)
})

setupNative({
  back () {
    if (dlg.open) return close(), true
    if (drawer.open) return drawer.close(), true
    if (page !== 'home' && page !== 'signedout') return go('home'), true
    return false
  }
})
if (isNative) document.documentElement.classList.add('native')
enter()
