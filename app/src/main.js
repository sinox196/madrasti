import './styles.css'
import { ic, box } from './icons.js'
import { logo, face, scene } from './art.js'
import { publicSchool, getState, getSession, commit, onChange, connect, status, login, logout, changePassword, listAccounts, setAccountPassword } from './sync.js'
import { setupNative, isNative } from './native.js'
import { roles, names, usernames, classes, subjects, teachers, colors, icons, days, times, end, slots, meals, clubs, documentTypes, MIN_PASSWORD, DEFAULT_SCHOOL } from '../../shared/constants.js'

const $ = s => document.querySelector(s), root = $('#root'), dlg = $('#modal'), drawer = $('#drawer')
const esc = v => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')

// ---- UI state -------------------------------------------------------------
let d = getState(), r = getSession()?.user.role ?? 0, k = 0, page = 'home', day = 0, filter = 0, timer, chatWith = null

const ctx = () => ({ r, k })
// The developer login (admin / admin, when the server enables it) acts as the administration.
const isDev = () => !!getSession()?.user.dev
const myName = () => isDev() ? 'Développeur' : names[r]
const myLogin = () => isDev() ? 'admin' : usernames[r]
const act = action => { d = commit(action, ctx()); return d }

// ---- Helpers --------------------------------------------------------------
const menu = { home: ['Accueil', 'home'], plan: ['Emploi du temps', 'calendar'], tasks: ['Devoirs', 'tasks'], grades: ['Notes', 'chart'], att: ['Assiduité', 'person'], msg: ['Messagerie', 'chat'], news: ['Annonces', 'meg'], fees: ['Paiements', 'wallet'], docs: ['Documents', 'file'], meet: ['Rendez-vous', 'clock'], people: ['Élèves et classes', 'users'], staff: ['Enseignants', 'cap'], more: ['Plus', 'more'], exams: ['Examens', 'pen'], reports: ['Bulletins', 'cap'], behavior: ['Comportement', 'heart'], complaints: ['Réclamations', 'meg'], transport: ['Transport', 'bus'], lunch: ['Cantine', 'lunch'], clubs: ['Activités', 'star'], bills: ['Factures et historique', 'ticket'], requests: ['Demandes', 'folder'], settings: ['Paramètres', 'settings'] }
const btn = (action, label, cls = 'btn') => `<button type="button" class="${cls}" data-a="${action}">${label}</button>`
const pill = (s, c = 'purple') => `<span class="pill ${c}">${s}</span>`
const txt = (a, b = '') => `<span class="grow"><strong>${a}</strong>${b ? `<span class="sub">${b}</span>` : ''}</span>`
const row = (ico, title, sub = '', end = '', action = '') => action ? btn(action, ico + txt(title, sub) + end, 'row') : `<div class="row">${ico + txt(title, sub) + end}</div>`
const panel = (title, body, link = '') => `<section class="panel">${title ? `<div class="heading between wrap"><h2>${title}</h2>${link}</div>` : ''}${body}</section>`
const empty = t => `<p class="empty">${t}</p>`
const see = (p, t = 'Tout voir') => btn('go:' + p, t, 'link')
const tabs = (arr, val, a, cls = '') => `<div class="tabs ${cls}">${arr.map((t, i) => btn(a + ':' + i, t, i === val ? 'on' : '')).join('')}</div>`
// The school's identity is a setting (Paramètres → Établissement), never hard-coded.
const info = () => ({ ...DEFAULT_SCHOOL, ...d.school })
const schoolName = () => esc(info().name)
const schoolLine = () => [info().city, info().year].filter(Boolean).map(esc).join(' · ')
const school = () => `<div class="school line">${box('school')}${txt(schoolName(), schoolLine())}</div>`
const sn = (g, i) => esc(d.students[g]?.[i])
const pupil = () => sn(k, 0), total = () => d.students.flat().length
const ownTasks = () => d.tasks.filter(t => t.k === k && (r !== 2 || t.s === 0))
const abs = () => d.attendance.filter(a => a.k === k && (r > 1 || a.id === 0) && a.state !== 'Présent')
const avg = () => { const g = d.grades[k].filter(t => t.values[0] != null); return g.length ? (g.reduce((s, t) => s + t.values[0], 0) / g.length).toFixed(1).replace('.', ',') : '–' }
const unpaid = () => d.amounts.reduce((s, v, i) => s + (d.fees[i] ? 0 : v), 0)
const unread = () => d.messages.filter(m => m.to === r && !m.seen).length
const pending = () => d.requests.filter(q => !q.ready).length + d.complaints.filter(q => !q.reply).length + d.appointments.filter(a => a.with === 3 && !a.ok).length + d.attendance.filter(a => a.state !== 'Présent' && a.reason && !a.valid).length
const childList = () => [0, 1].filter(j => r === 3 || j === k)
const ribbon = (i, a, b) => `<div class="ribbon">${box(i)}${txt(a, b)}</div>`
const receipt = (idx, month) => row(box('ticket', 'green'), month + ' 2026 · ' + sn(idx, 0), d.amounts[idx] + ' DT · Scolarité', pill('Reçu', 'green'), 'receipt:' + idx + ':' + month)
const translate = t => d.arabic[r] && t.ar ? { ...t, title: t.ar[0], body: t.ar[1] } : t
const due = t => t.date === '2026-12-15' ? 'Demain' : t.date === '2026-12-14' ? 'Aujourd’hui' : new Date(t.date + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...(t.date.slice(0, 4) !== '2026' ? { year: 'numeric' } : {}) })

// ---- Navigation -----------------------------------------------------------
const mainNav = () => [['home', 'plan', 'grades', 'tasks', 'msg'], ['home', 'plan', 'tasks', 'grades', 'msg'], ['home', 'people', 'att', 'grades', 'msg'], ['home', 'people', 'fees', 'requests', 'msg']][r]
const sections = () => [
  ['Général', ['home', 'news']],
  [r === 3 ? 'Administration' : 'Scolarité', [...(r > 1 ? ['people'] : []), ...(r === 3 ? ['staff'] : []), 'plan', ...(r !== 3 ? ['tasks'] : []), 'exams']],
  ['Suivi', [...(r !== 3 ? ['grades'] : []), ...(r < 2 ? ['reports'] : []), 'att', 'behavior']],
  ['Communication', ['msg', ...(r !== 1 ? ['meet'] : []), ...([0, 3].includes(r) ? ['complaints'] : [])]],
  ...([0, 3].includes(r) ? [['Finances', ['fees', 'bills']]] : []),
  ['Vie scolaire', ['docs', ...(r === 3 ? ['requests'] : []), 'transport', 'lunch', 'clubs']],
  ['Compte', ['settings']]
]
const routes = () => sections().flatMap(g => g[1])
const labelFor = (p, short = false) => (short ? { plan: 'Planning', msg: 'Messages', att: 'Appel', people: r === 2 ? 'Classes' : 'Élèves', fees: 'Finances', requests: 'Demandes' }[p] : { att: r === 2 ? 'Appel et assiduité' : 'Absences et retards', people: r === 2 ? 'Mes classes' : 'Élèves et classes', news: 'Actualités', docs: 'Documents' }[p]) || menu[p][0]
const mobileQuery = matchMedia('(max-width:759px)'), tabletQuery = matchMedia('(min-width:760px) and (max-width:1030px)')
let slim = tabletQuery.matches

function iconButton (a, i, title, cls = 'circle') { return `<button type="button" data-a="${a}" aria-label="${title}" title="${title}" class="${cls}">${ic(i, 22)}</button>` }
function nav (p, m = false) {
  const label = labelFor(p, m), n = p === 'msg' ? unread() : p === 'requests' ? pending() : 0
  return `<button type="button" class="${m ? 'tabbtn' : 'nav'} ${page === p ? 'on' : ''}" ${page === p ? 'aria-current="page"' : ''} data-a="go:${p}" aria-label="${label}${n ? ', ' + n + ' en attente' : ''}" title="${label}">${ic(menu[p][1], m ? 23 : 20)}<span>${label}</span>${n ? `<span class="count">${n}</span>` : ''}</button>`
}
const links = () => sections().map(([name, pages]) => `<section class="navgroup"><div class="cap">${name}</div>${pages.map(p => nav(p)).join('')}</section>`).join('') + '<p class="empty noresults" hidden>Aucune rubrique trouvée.</p>'
const searchBar = () => `<label class="find">${ic('search', 19)}<input aria-label="Rechercher une rubrique" placeholder="Rechercher une rubrique" type="search" autocomplete="off"></label>`

function render () {
  if (page === 'signedout') return
  document.title = 'Madrasti · ' + info().name
  const pos = $('.railscroll')?.scrollTop || 0
  const label = r === 3 ? 'Administration' : 'Espace ' + roles[r].toLowerCase()
  document.body.classList.toggle('slim', slim && !mobileQuery.matches)
  root.innerHTML = `<aside class="rail"><div class="railhead">${logo}</div><nav aria-label="Rubriques" class="railscroll">${links()}</nav>${school()}</aside>
<main><header class="top"><div class="inner between"><div class="line leading">${iconButton('drawer', 'menu', mobileQuery.matches ? 'Ouvrir le menu' : slim ? 'Développer le menu' : 'Réduire le menu', 'circle hamburger')}<div class="phoneLogo">${logo}</div>${btn('roles', label + ic('down', 17), 'switch wide')}</div><div class="line tools">${btn('search', ic('search', 18) + '<span>Rechercher</span><kbd>Ctrl K</kbd>', 'finder wide')}${iconButton('alerts', 'bell', 'Notifications', `circle alarm ${d.read[r] || d.silent[r] ? '' : 'unread'}`)}<div class="split wide"></div>${btn('roles', face(r, 38) + `<span class="wide">${myName()}</span><span class="roleSmall">${['Parent', 'Élève', 'Prof', 'Admin'][r]}</span>` + ic('down', 16), 'profile')}</div></div></header>
<div class="body stack">${page === 'home' ? dashboard() : detail()}</div></main><nav aria-label="Accès rapide" class="bottom">${mainNav().map(p => nav(p, true)).join('')}</nav>`
  const rail = $('.railscroll'); rail.scrollTop = pos
  const current = rail.querySelector('.on')
  if (current && !mobileQuery.matches) { const b = current.getBoundingClientRect(), v = rail.getBoundingClientRect(); if (b.top < v.top || b.bottom > v.bottom) rail.scrollTop += b.top - v.top - v.height * 0.38 }
}

function openDrawer (search = false) {
  drawer.innerHTML = `<div class="drawerhead between">${logo}${iconButton('closeDrawer', 'x', 'Fermer le menu')}</div><div class="drawerbody">${btn('roles', face(r, 40) + txt(myName(), roles[r] + ' · ' + schoolName()) + ic('swap', 19), 'line identity')}${searchBar()}<nav aria-label="Menu des rubriques">${links()}</nav></div>`
  drawer.showModal(); $('.drawerbody').scrollTop = 0; if (search) drawer.querySelector('input').focus()
}
function adapt () { slim = tabletQuery.matches; drawer.close(); render() }
mobileQuery.addEventListener('change', adapt); tabletQuery.addEventListener('change', adapt)
drawer.addEventListener('click', e => { if (e.target === drawer && e.clientX >= drawer.getBoundingClientRect().right) drawer.close() })
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !dlg.open && page !== 'signedout') { e.preventDefault(); if (!drawer.open) openDrawer(true); else drawer.querySelector('input').focus() } })
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()
const keywords = { transport: 'bus trajet', att: 'assiduité présence appel', docs: 'attestation certificat demandes', news: 'annonces', fees: 'frais scolarité', plan: 'planning horaire', msg: 'messages contact', settings: 'profil langue sécurité déconnexion', lunch: 'repas menu' }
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

// ---- Screens --------------------------------------------------------------
function hero () {
  const student = r === 1
  const pick = r === 0
    ? btn('kids', face(k ? 4 : 1, 33) + `<span class="childname">${pupil()} <small><span class="dot"> · </span>${classes[k]}</small></span>` + ic('down', 16), 'child line')
    : btn(r === 3 ? 'peopleList' : student ? 'go:plan' : 'kids', ic(student ? 'cap' : 'school') + (r === 3 ? schoolName() : student ? 'Classe de 6ᵉ A' : 'Maths · ' + classes[k]) + (r === 2 ? ic('down', 16) : ''), 'child line')
  return `<section class="hero">${scene}<div><div class="line date">${ic('calendar', 17)}Lundi 14 décembre 2026</div><h1>Bonjour, ${myName().split(' ')[0]} !</h1>${pick}</div></section>`
}

function dashboard () {
  const todo = ownTasks().filter(t => !t.done).length, na = abs().filter(a => a.state === 'Absent').length
  const teacherGrades = d.grades[k].filter(g => g.s === 0).length
  const stats = r === 3
    ? [[total(), 'Élèves', 'users', 'purple', 'people'], [teachers.length, 'Enseignants', 'cap', 'blue', 'staff'], [d.attendance.filter(a => a.state === 'Absent' && a.date === '14 déc.').length, 'Absents du jour', 'person', 'orange', 'att'], [unpaid(), 'À encaisser', 'wallet', 'rose', 'fees', 'DT']]
    : r === 2
      ? [[d.students[k].length, 'Mes élèves', 'users', 'purple', 'people'], [abs().filter(a => a.date === '14 déc.').length, 'Appel du jour', 'person', 'orange', 'att'], [teacherGrades, teacherGrades === 1 ? 'Évaluation' : 'Évaluations', 'chart', 'green', 'grades'], [ownTasks().length, ownTasks().length === 1 ? 'Devoir publié' : 'Devoirs publiés', 'tasks', 'rose', 'tasks']]
      : [[d.private[r] ? '•••' : avg(), 'Moyenne', 'chart', 'purple', 'grades', '/20'], [todo, 'Devoirs à faire', 'tasks', 'orange', 'tasks'], [na, na > 1 ? 'Absences' : 'Absence', 'person', 'green', 'att'], r === 0 ? [d.fees[k] ? 0 : d.amounts[k], 'À payer', 'wallet', 'rose', 'fees', 'DT'] : [lessons(0).length, 'Cours du jour', 'book', 'blue', 'plan']]
  const actions = r === 2 ? [['call', 'Faire l’appel', 'person'], ['addGrade', 'Saisir les notes', 'chart'], ['addTask', 'Donner un devoir', 'tasks']] : [['addStudent', 'Inscrire un élève', 'users'], ['addNews', 'Publier une annonce', 'meg'], ['go:docs', 'Traiter les demandes', 'file']]
  const quick = () => panel('Actions rapides', actions.map(([a, t, i], j) => row(box(i, colors[j]), t, '', '', a)).join(''))
  const left = r === 3 ? quick() : panel(r === 2 ? 'Mes cours du jour' : 'Cours du jour', planList(0, true), see('plan', 'Voir tout'))
  const right = r === 3
    ? panel('Suivi administratif', row(box('folder', 'blue'), 'Toutes les demandes', pending() + ' en attente', '', 'go:requests') + row(box('clock', 'orange'), 'Rendez-vous', d.appointments.filter(a => a.with === 3 && !a.ok).length + ' à confirmer', '', 'go:meet') + row(box('wallet', 'rose'), 'Scolarité de décembre', unpaid() + ' DT à encaisser', '', 'go:fees'))
    : r === 2 ? quick() : panel('Devoirs à faire', taskList(true), see('tasks', 'Voir tout'))
  return hero() + `<div class="stats">${stats.map(([v, t, i, c, p, u]) => btn('go:' + p, box(i, c, 25) + `<span><b class="value">${v}${u ? `<small>${u}</small>` : ''}</b><span class="sub">${t}</span></span>`, 'stat line')).join('')}</div><div class="cols">${left + right}</div>` + panel('Annonces de l’école', newsList(2), see('news', 'Voir tout'))
}

const lessons = j => d.schedule[k][j].map((s, i) => ({ s, i })).filter(l => r !== 2 || l.s === 0)
function planList (j, short = false) {
  const ls = lessons(j)
  return `<div>${(short ? ls.slice(0, 4) : ls).map(({ s, i }) => btn('lesson:' + j + ':' + i, `<span class="time">${times[i]}<small>${end[i]}</small></span><span class="track ${colors[s]}"></span>` + box(icons[s], colors[s]) + txt(subjects[s], (r === 2 ? classes[k] : teachers[s]) + ' · Salle ' + (k ? 6 : 12)) + (j === 0 && i === 1 ? pill('En cours', 'green') : ''), 'lesson')).join('') || empty('Aucun cours ce jour.')}</div>`
}
function taskList (short = false) {
  const list = ownTasks().filter(t => short ? !t.done : r === 2 || filter === 0 || (filter === 1 ? !t.done : t.done)).sort((a, b) => Number(!!a.done) - Number(!!b.done) || a.date.localeCompare(b.date))
  return `<div class="tasks">${list.slice(0, short ? 3 : 999).map(t => {
    const i = d.tasks.indexOf(t)
    const check = r === 2 ? box('tasks') : btn('toggle:' + i, t.done ? ic('check', 16) : '', 'check ' + (t.done ? 'done' : '')).replace('type=', `aria-label="${t.done ? 'Rouvrir' : 'Terminer'} le devoir de ${subjects[t.s]}" type=`)
    return `<div class="row ${colors[t.s]}">${check}${btn('task:' + i, txt(subjects[t.s], esc(t.title)) + pill(ic('clock', 13) + (t.done ? 'Terminé' : due(t)), t.done ? 'green' : t.date <= '2026-12-15' ? 'rose' : t.date === '2026-12-16' ? 'orange' : 'blue'), 'task grow')}</div>`
  }).join('') || empty('Aucun devoir dans cette liste.')}</div>`
}
const newsList = (n = 999) => d.news.slice(0, n).map(translate).map((a, i) => row(box('meg', i % 2 ? 'green' : 'purple'), esc(a.title), esc(a.body.slice(0, 84)) + (a.body.length > 84 ? '…' : ''), pill(esc(a.date), 'gray'), 'news:' + i)).join('')
const thread = i => d.messages.filter(m => (m.from === r && m.to === i) || (m.to === r && m.from === i))

function extra () {
  switch (page) {
    case 'exams': return (r === 2 || r === 3 ? btn('exam', ic('plus') + 'Planifier une évaluation') : '') + panel('Prochaines évaluations', d.exams.filter(t => t.k === k && (r !== 2 || t.s === 0)).sort((a, b) => a.date.localeCompare(b.date)).map(t => row(box(icons[t.s], colors[t.s]), subjects[t.s], esc(t.topic) + ' · ' + esc(t.time), pill(due(t), 'purple'))).join('') || empty('Aucun examen prévu.'))
    case 'reports': return ribbon('cap', pupil() + ' · ' + classes[k], 'Bulletin du 1er trimestre · 2026 – 2027') + panel('Moyenne générale', `<div class="tally">${avg()} / 20</div><small>Moyenne simple des évaluations publiées</small>` + subjects.map((s, i) => { const v = d.grades[k].filter(g => g.s === i && g.values[0] != null).map(g => g.values[0]); return v.length ? row(box(icons[i], colors[i]), s, '', pill((v.reduce((a, b) => a + b, 0) / v.length).toFixed(1).replace('.', ',') + ' /20')) : '' }).join(''), btn('print', 'Imprimer', 'link'))
    case 'behavior': return (r > 1 ? btn('remark', ic('plus') + 'Ajouter une observation') : '') + panel('Carnet de suivi', d.remarks.filter(t => t.k === k && (r > 1 || t.id === 0)).map(t => row(box('heart', 'rose'), r > 1 ? sn(k, t.id) : esc(t.by), esc(t.text) + ' · ' + esc(t.date))).join('') || empty('Aucune observation.'))
    case 'complaints': return (r === 0 ? btn('complaint', ic('plus') + 'Nouvelle réclamation') : '') + panel('Échanges avec la direction', d.complaints.map((q, h) => row(box('chat', 'blue'), esc(q.title), sn(q.k, 0), pill(q.reply ? 'Répondu' : 'En attente', q.reply ? 'green' : 'orange'), 'ticket:' + h)).join('') || empty('Aucune réclamation en cours.'))
    case 'transport': return ribbon('bus', 'Ligne 2', 'Trajet de démonstration') + panel('Horaires du bus', `<ul class="route">${['Arrêt 1 · Centre-ville', 'Arrêt 2 · Avenue principale', 'Arrêt 3 · Quartier résidentiel', info().name].map((s, h) => `<li>${txt(s + (r < 2 && h === k ? ' · Mon arrêt' : ''), ['07:05', '07:15', '07:25', '07:45'][h] + ' le matin · ' + ['17:00', '16:50', '16:40', '16:20'][h] + ' au retour')}</li>`).join('')}</ul>`) + (r !== 3 ? btn('chat:3', 'Contacter la direction', 'btn secondary') : '')
    case 'lunch': return panel('Menu du 14 au 18 décembre', meals.map((m, h) => row(box('lunch', colors[h]), days[h], m, r === 0 ? btn('meal:' + h, d.meals[k][h] ? 'Annuler' : 'Réserver', 'link') : r === 1 ? (d.meals[k][h] ? pill('Réservé', 'green') : '') : r === 3 ? pill(d.meals.filter(a => a[h]).length + ' rés.') : '')).join('')) + (r === 3 ? '<small>Réservations de la famille de démonstration.</small>' : '')
    case 'clubs': return panel('Clubs de l’école', clubs.map(([t, b, icon], h) => row(box(icon, colors[h]), t, b, r === 0 ? btn('club:' + h, d.clubs[k][h] ? 'Annuler' : 'Inscrire', 'link') : r === 1 ? (d.clubs[k][h] ? pill('Inscrit', 'green') : '') : pill(d.clubs.filter(a => a[h]).length + ' inscrit(s)'))).join(''))
    case 'bills': return panel('Factures de décembre', childList().map(h => row(box('ticket'), sn(h, 0), d.amounts[h] + ' DT · N° 2026-12-0' + (h + 1), pill(d.fees[h] ? 'Réglée' : 'À payer', d.fees[h] ? 'green' : 'orange'), 'pay:' + h)).join('')) + panel('Historique des paiements', childList().map(h => (d.fees[h] ? receipt(h, 'Décembre') : '') + receipt(h, 'Novembre') + receipt(h, 'Octobre')).join(''))
    case 'requests': return panel('À traiter · ' + pending(), [['Documents', 'docs', d.requests.filter(q => !q.ready).length], ['Rendez-vous', 'meet', d.appointments.filter(q => q.with === 3 && !q.ok).length], ['Réclamations', 'complaints', d.complaints.filter(q => !q.reply).length], ...classes.map((s, h) => ['Justificatifs · ' + s, 'att', d.attendance.filter(a => a.k === h && a.state !== 'Présent' && a.reason && !a.valid).length])].map(([title, p, n], h) => row(box(menu[p][1], colors[h]), title, '', pill(n, n ? 'orange' : 'gray'), h >= 3 ? 'checkGroup:' + (h - 3) : 'go:' + p)).join(''))
    case 'settings': return panel('Mon compte', row(face(r, 46), myName(), roles[r] + ' · ' + myLogin(), '', 'roles') + (isDev() ? '' : row(box('settings', 'purple'), 'Mot de passe', 'Changer mon mot de passe', pill('Modifier'), 'password')) + (r === 3 ? row(box('users', 'green'), 'Comptes des profils', 'Activer un compte, réinitialiser un mot de passe', pill('Gérer'), 'accounts') : '')) + (r === 3 ? panel('Établissement', row(box('school', 'blue'), schoolName(), schoolLine() || 'Ville et année scolaire non renseignées', pill('Modifier'), 'schoolForm')) : '') + panel('Préférences', '' + row(box('bell', 'blue'), 'Notifications', 'Pastille dans l’en-tête', pill(d.silent[r] ? 'Masquée' : 'Visible', d.silent[r] ? 'gray' : 'green'), 'silent') + row(box('globe', 'orange'), 'Langue des annonces', 'Annonces initiales de l’école', pill(d.arabic[r] ? 'العربية' : 'Français'), 'language')) + panel('Confidentialité', row(box('person', 'green'), 'Masquer la moyenne', 'Sur l’écran d’accueil', pill(d.private[r] ? 'Oui' : 'Non'), 'privacy').repeat(r < 2 ? 1 : 0) + row(box('signout', 'rose'), 'Déconnexion', 'Se déconnecter de cet appareil', '', 'signout') + (r === 3 ? row(box('swap', 'gray'), 'Réinitialiser la démo', 'Effacer les modifications pour tous', '', 'reset') : '')) + syncPanel()
  }
}
function syncPanel () {
  const s = status()
  return panel('Synchronisation', row(box('swap', s.online ? 'green' : 'orange'), s.online ? 'Connecté à l’école' : 'Hors ligne', s.pending ? s.pending + ' modification(s) en attente d’envoi' : 'Toutes les modifications sont enregistrées', pill(s.online ? 'En ligne' : 'Hors ligne', s.online ? 'green' : 'orange')))
}

function detail () {
  const add = (a, t) => btn(a, ic('plus', 18) + t), content = {
    more: () => panel('', routes().filter(p => !mainNav().includes(p)).map(p => row(box(menu[p][1]), menu[p][0], '', '', 'go:' + p)).join('') + row(box('person', 'orange'), 'Mon compte', myName() + ' · ' + roles[r], '', 'roles') + school()),
    plan: () => tabs(days.map((s, i) => s.slice(0, 3) + ' ' + (14 + i)), day, 'day', 'days') + panel(days[day] + ' ' + (14 + day) + ' décembre', planList(day), r === 3 ? btn('schedule', 'Modifier', 'link') : ''),
    tasks: () => (r === 2 ? add('addTask', 'Donner un devoir') : tabs(['Tous', 'À faire', 'Terminés'], filter, 'filter')) + panel('', taskList()),
    grades: () => (r === 2 ? add('addGrade', 'Saisir les notes') : panel('Moyenne du trimestre', `<strong class="grade">${avg()} / 20</strong><p class="sub">Moyenne simple des évaluations publiées</p>`, btn('print', 'Imprimer', 'link'))) + panel('1er trimestre', d.grades[k].map((g, i) => r === 2 && g.s !== 0 ? '' : row(box(icons[g.s], colors[g.s]), subjects[g.s] + ' · ' + esc(g.label), esc(g.date), r === 2 ? pill('Modifier') : `<b class="grade">${g.values[0] ?? '–'}<small> /20</small></b>`, r === 2 ? 'editGrade:' + i : '')).join('')),
    att: () => (r === 2 ? btn('call', ic('person') + 'Faire l’appel du jour') : '') + panel('Absences et retards', abs().map(a => row(box('clock', a.state === 'Absent' ? 'rose' : 'orange'), (r > 1 ? sn(k, a.id) + ' · ' : '') + (a.state === 'Absent' ? 'Absence' : 'Retard'), esc(a.date) + ' · Maths' + (a.reason ? ' · ' + esc(a.reason) : ''), a.valid ? pill('Justifié', 'green') : a.reason ? (r === 3 ? btn('validate:' + d.attendance.indexOf(a), 'Valider', 'link') : pill('En attente', 'orange')) : r === 0 ? btn('justify:' + d.attendance.indexOf(a), 'Justifier', 'link') : pill('À justifier', 'rose'))).join('') || empty('Aucune absence ni aucun retard.')),
    msg: () => panel('Conversations', roles.map((t, i) => { if (i === r || i + r === 1) return ''; const a = thread(i), n = a.filter(m => m.to === r && !m.seen).length; return row(face(i, 45), names[i], t + ' · ' + (a.length ? esc(a.at(-1).text.slice(0, 65)) : 'Nouvelle conversation'), n ? pill(n) : ic('chat'), 'chat:' + i) }).join('')),
    news: () => (r === 3 ? add('addNews', 'Publier une annonce') : '') + panel('', newsList()),
    fees: () => panel(r === 3 ? 'Famille ' + esc(d.students[0][0].split(' ').slice(1).join(' ')) + ' · Décembre 2026' : 'Scolarité · Décembre 2026', d.fees.map((paid, i) => r === 0 && i !== k ? '' : row(box('wallet', paid ? 'green' : 'rose'), sn(i, 0), d.amounts[i] + ' DT · ' + (paid ? 'Réglé' : 'Échéance le 18 déc.'), pill(paid ? 'Reçu' : r === 0 ? 'Payer' : 'Encaisser', paid ? 'green' : 'purple'), 'pay:' + i)).join('')) + '<small>Simulation uniquement. Aucun débit réel.</small>',
    docs: () => (r === 0 ? add('request', 'Demander un document') : '') + panel('Documents scolaires', (r !== 3 ? row(box('chart'), 'Relevé de notes', 'Premier trimestre', pill('Consulter'), 'go:grades') : '') + d.requests.map((q, i) => r !== 3 && q.k !== k ? '' : row(box('file', 'blue'), esc(q.title), sn(q.k, 0), q.ready ? pill('Ouvrir', 'green') : r === 3 ? pill('Préparer') : pill('En attente', 'orange'), q.ready ? 'doc:' + i : r === 3 ? 'ready:' + i : '')).join('') || empty('Aucune demande de document.')),
    meet: () => (r === 0 ? add('book', 'Demander un rendez-vous') : '') + panel('Samedi 19 décembre', d.appointments.map((a, i) => r !== 0 && a.with !== r ? '' : row(box('calendar', 'purple'), a.hour + ' · ' + names[r === 0 ? a.with : 0], sn(a.k, 0) + ' · ' + esc(a.subject), a.ok ? pill('Confirmé', 'green') : r === 0 ? pill('En attente', 'orange') : btn('approve:' + i, 'Confirmer', 'link'))).join('') || empty('Aucun rendez-vous prévu.')),
    people: () => (r === 3 ? add('addStudent', 'Inscrire un élève') : '') + panel('Liste des élèves', d.students[k].map((n, i) => row(box('person', colors[i % 5]), esc(n), classes[k], pill('Fiche', 'gray'), 'student:' + i)).join('')),
    staff: () => panel('Équipe pédagogique', teachers.map((t, i) => row(box(icons[i], colors[i]), t, subjects[i], pill('2 classes', 'gray'), 'staff:' + i)).join(''))
  }
  const picker = ['plan', 'tasks', 'grades', 'att', 'people', 'docs', 'fees', 'bills', 'lunch', 'transport', 'clubs', 'reports', 'behavior', 'exams'].includes(page) && r !== 1 && !(r === 3 && ['fees', 'docs', 'bills', 'lunch', 'clubs', 'transport'].includes(page))
  return `<div>${btn('go:home', 'Accueil', 'link back')}<div class="between wrap"><h1>${page === 'att' && r === 2 ? 'Appel et assiduité' : labelFor(page)}</h1>${picker ? btn('kids', (r === 0 ? face(k ? 4 : 1, 27) + pupil().split(' ')[0] + ' · ' : '') + classes[k] + ic('down', 16), 'chip purple') : ''}</div></div>` + (content[page] ? content[page]() : extra())
}

function signedOut (message = '') {
  close(); drawer.close(); page = 'signedout'; document.body.classList.remove('slim'); $('.sync').hidden = true
  root.innerHTML = `<div class="choices">${logo}<section class="panel"><form data-form="login" class="stack" novalidate>
<div><h2>Connexion</h2><span class="sub">Choisissez votre profil, puis saisissez votre identifiant et votre mot de passe.</span></div>
<div class="profiles">${['Parent', 'Élève', 'Prof', 'Admin'].map((t, h) => btn('pick:' + h, face(h, 34) + `<span>${t}</span>`, 'pick').replace('type=', `aria-label="${roles[h]}" type=`)).join('')}</div>
<label>Identifiant<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="60" required></label>
<label>Mot de passe<input name="password" type="password" autocomplete="current-password" maxlength="128" required></label>
<p class="error" role="alert"${message ? '' : ' hidden'}>${esc(message)}</p>
<button class="btn">Se connecter</button></form></section>
<p class="empty"><span class="schoolname"></span><small>Pas encore de mot de passe ? Demandez-le à l’administration.</small></p></div>`
  window.scrollTo(0, 0)
  document.title = 'Madrasti'
  publicSchool().then(sc => { const el = root.querySelector('.schoolname'); if (el && sc?.name) el.innerHTML = esc([sc.name, sc.city].filter(Boolean).join(' · ')) + '<br>' }).catch(() => {})
}

// After an administrator sets a temporary password, the user picks their own.
function mustChange () {
  close(); drawer.close(); page = 'signedout'; document.body.classList.remove('slim'); $('.sync').hidden = true
  root.innerHTML = `<div class="choices">${logo}<section class="panel">${passwordForm('firstPassword', true)}</section></div>`
}
const passwordForm = (name, first = false) => `<form data-form="${name}" class="stack">
${first ? `<div><h2>Bienvenue, ${esc(names[r].split(' ')[0])} !</h2><span class="sub">Choisissez votre mot de passe personnel pour continuer.</span></div>` : ''}
<input type="text" name="username" value="${usernames[r]}" autocomplete="username" hidden>
<label>${first ? 'Mot de passe temporaire' : 'Mot de passe actuel'}<input name="current" type="password" autocomplete="current-password" required maxlength="128"></label>
<label>Nouveau mot de passe<input name="next" type="password" autocomplete="new-password" required minlength="${MIN_PASSWORD}" maxlength="128"></label>
<label>Confirmer le nouveau mot de passe<input name="again" type="password" autocomplete="new-password" required minlength="${MIN_PASSWORD}" maxlength="128"></label>
<small>Au moins ${MIN_PASSWORD} caractères.</small><p class="error" role="alert" hidden></p>
<button class="btn">${first ? 'Continuer' : 'Changer le mot de passe'}</button>${first ? btn('signout', 'Se déconnecter', 'link mid') : ''}</form>`
const suggest = () => { const a = 'abcdefghjkmnpqrstuvwxyz23456789', v = crypto.getRandomValues(new Uint8Array(10)); return [...v].map(x => a[x % a.length]).join('') }

function enter () {
  const user = getSession()?.user
  if (!user) return signedOut()
  r = user.role; k = 0
  if (user.mustChange) return mustChange()
  d = getState(); page = 'home'; render(); window.scrollTo(0, 0)
  connect()
}

// ---- Dialogs --------------------------------------------------------------
function toast (t) { const el = $('.toast'); el.textContent = t; el.hidden = false; clearTimeout(timer); timer = setTimeout(() => { el.hidden = true }, 2550) }
function close () { chatWith = null; if (dlg.open) dlg.close() }
function update (t) { close(); render(); if (t) toast(t) }
function go (p) { if (!routes().includes(p) && p !== 'more') return; page = p; day = 0; filter = 0; update(); window.scrollTo(0, 0) }
function modal (title, body) {
  dlg.innerHTML = `<div class="dialogtop between"><h2>${title}</h2>${btn('close', ic('x'), 'circle').replace('type=', 'aria-label="Fermer" type=')}</div><div class="inside">${body}</div>`
  if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0
}
dlg.addEventListener('click', e => { if (e.target === dlg) { const b = dlg.getBoundingClientRect(); if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) close() } })
dlg.addEventListener('close', () => { chatWith = null })
const field = (n, t, type = 'text', v = '', extras = '') => `<label>${t}<input name="${n}" type="${type}" value="${esc(v)}" maxlength="90" required ${extras}></label>`
const area = t => `<label>${t}<textarea name="text" required maxlength="600" rows="3"></textarea></label>`
const select = (n, t, opts, v = 0) => `<label>${t}<select name="${n}">${opts.map((o, i) => `<option value="${i}" ${v == i ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>` // eslint-disable-line eqeqeq
function form (title, a, body, cta = 'Enregistrer') { modal(title, `<form data-form="${a}" class="stack">${body}<button class="btn">${cta}</button></form>`) }

function viewChat (i) {
  if (thread(i).some(m => m.to === r && !m.seen)) act({ type: 'seen', i })
  const draft = chatWith === i ? dlg.querySelector('textarea')?.value : ''
  render()
  form(names[i], 'chat:' + i, `<div class="stack compact">${thread(i).map(m => `<div class="bubble ${m.from === r ? 'mine' : ''}">${esc(m.text)}</div>`).join('') || empty('Commencez la conversation.')}</div>` + area('Votre message'), 'Envoyer')
  chatWith = i
  if (draft) dlg.querySelector('textarea').value = draft
  dlg.scrollTop = dlg.scrollHeight
}

function dispatch (action) {
  const [a, x, y] = action.split(':'), i = Number(x), j = Number(y)
  switch (a) {
    case 'drawer': if (mobileQuery.matches) openDrawer(); else { slim = !slim; render() } break
    case 'search': openDrawer(true); break
    case 'closeDrawer': drawer.close(); break
    case 'signout':
      if (status().pending && page !== 'signedout') form('Se déconnecter', 'signout', `<p>${status().pending} modification(s) n’ont pas encore été envoyées et seront perdues.</p>`, 'Se déconnecter quand même')
      else { logout(); signedOut() }
      break
    case 'schoolForm': form('Établissement', 'school', field('name', 'Nom de l’établissement', 'text', info().name) + `<label>Ville<input name="city" type="text" value="${esc(info().city)}" maxlength="40" data-optional></label>` + `<label>Année scolaire<input name="year" type="text" value="${esc(info().year)}" maxlength="20" data-optional></label>` + '<small>Ces informations apparaissent dans l’application, sur les reçus et les documents.</small>', 'Enregistrer'); break
    case 'pick': {
      // Only selects the profile: the username stays for the person to type.
      const f = root.querySelector('[data-form=login]')
      f.dataset.role = i
      root.querySelectorAll('.pick').forEach((b, h) => { b.classList.toggle('on', h === i); b.setAttribute('aria-pressed', h === i) })
      f.elements.username.focus()
      break
    }
    case 'password': modal('Changer le mot de passe', passwordForm('password')); break
    case 'accounts':
      modal('Comptes des profils', '<p class="empty">Chargement…</p>')
      listAccounts().then(list => modal('Comptes des profils', list.map(u => row(face(u.role, 44), esc(u.name), roles[u.role] + ' · ' + esc(u.username), u.role === 3 ? pill('Vous', 'gray') : pill(u.mustChange ? 'Temporaire' : u.active ? 'Actif' : 'Inactif', u.mustChange ? 'orange' : u.active ? 'green' : 'gray'), u.role === 3 ? '' : 'acct:' + u.role)).join('') + '<div class="inset"><small>Choisissez un profil pour lui attribuer un mot de passe temporaire. La personne le remplacera à sa première connexion. Ses autres sessions seront fermées.</small></div>')).catch(e => modal('Comptes des profils', `<p class="error">${esc(e.message)}</p>`))
      break
    case 'acct': form(names[i], 'acct:' + i, row(face(i, 44), roles[i], 'Identifiant : ' + usernames[i]) + `<label>Mot de passe temporaire<input name="pw" type="text" value="${suggest()}" minlength="${MIN_PASSWORD}" maxlength="128" required autocomplete="off" spellcheck="false"></label><small>Communiquez-le à ${esc(names[i])} de façon privée.</small><p class="error" role="alert" hidden></p>`, 'Enregistrer'); break
    case 'silent': act({ type: 'silent' }); update(); break
    case 'language': act({ type: 'language' }); update('Langue des annonces mise à jour'); break
    case 'privacy': act({ type: 'privacy' }); update(); break
    case 'exam': form('Nouvelle évaluation', a, select('group', 'Classe', classes, k) + (r === 3 ? select('sub', 'Matière', subjects) : '') + field('topic', 'Chapitre') + field('date', 'Date', 'date', '2026-12-18', 'min="2026-12-14"') + field('time', 'Heure', 'time', '08:00'), 'Publier'); break
    case 'remark': form('Observation · ' + classes[k], a, select('student', 'Élève', d.students[k]) + area('Observation à partager'), 'Enregistrer'); break
    case 'complaint': form('Réclamation', a, select('group', 'Enfant', d.students.map(s => s[0]), k) + field('title', 'Objet') + area('Message à la direction'), 'Envoyer'); break
    case 'ticket': {
      const q = d.complaints[i]; if (!q) return
      const body = `<div class="stack compact"><h3>${esc(q.title)}</h3><p>${esc(q.text)}</p>${q.reply ? `<div class="inset">${txt('Réponse de la direction', esc(q.reply))}</div>` : pill('En attente', 'orange')}</div>`
      if (r === 3 && !q.reply) form('Réclamation', action, body + area('Réponse'), 'Répondre'); else modal('Réclamation', body)
      break
    }
    case 'meal': case 'club': {
      act({ type: a, i })
      const on = d[a === 'meal' ? 'meals' : 'clubs'][k][i]
      update(on ? (a === 'meal' ? 'Repas réservé' : 'Inscription confirmée') : 'Annulation confirmée')
      break
    }
    case 'receipt': modal('Reçu de démonstration', row(box('ticket', 'green'), sn(i, 0), esc(y) + ' 2026 · ' + classes[i], pill(d.amounts[i] + ' DT')) + `<p>${schoolName()} · Scolarité réglée</p>`); break
    case 'checkGroup': k = i; go('att'); break
    case 'go': go(x); break
    case 'close': close(); break
    case 'print': window.print(); break
    case 'roles': modal('Mon compte', row(face(r, 48), myName(), roles[r] + ' · ' + myLogin(), pill(isDev() ? 'Développeur' : 'Connecté', isDev() ? 'orange' : 'green')) + (isDev() ? '' : row(box('settings'), 'Mot de passe', 'Changer mon mot de passe', '', 'password')) + (r === 3 ? row(box('users', 'green'), 'Comptes des profils', 'Mots de passe des autres profils', '', 'accounts') : '') + row(box('signout', 'rose'), 'Se déconnecter', 'Pour changer de profil sur cet appareil', '', 'signout')); break
    case 'reset': form('Réinitialiser la démo', 'reset', 'Toutes les modifications de la démo seront effacées, sur tous les appareils.', 'Réinitialiser'); break
    case 'kids': modal(r === 0 ? 'Mes enfants' : 'Choisir une classe', classes.map((t, h) => row(r === 0 ? face(h ? 4 : 1, 44) : box('users'), r === 0 ? sn(h, 0) : t, r === 0 ? t : d.students[h].length + ' élèves', h === k ? ic('check') : '', 'kid:' + h)).join('')); break
    case 'kid': k = i; filter = 0; update(); break
    case 'peopleList': go('people'); break
    case 'alerts': {
      if (!d.read[r]) act({ type: 'readAlerts' })
      render()
      modal('Notifications', d.alerts.filter(t => t.to.includes(r)).slice(0, 15).map(t => row(box('bell'), esc(t.title), '14 déc.')).join('') + (unread() ? row(box('chat', 'blue'), 'Messages non lus', unread() + ' à consulter', '', 'go:msg') : '') + row(box('meg', 'orange'), esc(translate(d.news[0]).title), esc(d.news[0].date), '', 'news:0') + (r < 2 ? row(box('chart', 'green'), 'Note publiée', 'Mathématiques · ' + (d.grades[k].find(g => g.s === 0)?.values[0] ?? '–') + '/20', '', 'go:grades') : ''))
      break
    }
    case 'day': day = i; render(); break
    case 'filter': filter = i; render(); break
    case 'lesson': {
      const s = d.schedule[k][i][j]
      modal(subjects[s], `<div class="stack">${row(box('calendar'), days[i] + ' ' + (14 + i) + ' décembre', times[j] + ' – ' + end[j])}${row(box('school', 'green'), 'Salle ' + (k ? 6 : 12), classes[k] + ' · ' + teachers[s])}${r === 2 && i === 0 ? btn('call', 'Faire l’appel du jour') : r === 3 ? btn('schedule', 'Modifier la journée') : btn('go:tasks', 'Consulter mes devoirs')}</div>`)
      break
    }
    case 'schedule': form('Planning · ' + classes[k], 'schedule', d.schedule[k][day].map((s, h) => select('s' + h, times[h] + ' – ' + end[h], subjects, s)).join(''), 'Publier les changements'); break
    case 'task': {
      const t = d.tasks[i]; if (!t) return
      modal(subjects[t.s], `<div class="stack">${pill(due(t), 'orange')}<h3>${esc(t.title)}</h3><p>${esc(t.desc || 'Préparer le travail dans le cahier.')}</p><small>${teachers[t.s]} · ${classes[k]}</small>${r !== 2 ? btn('toggle:' + i, t.done ? 'Marquer à faire' : 'Marquer comme terminé') : pill(t.done ? 'Terminé par ' + pupil() : 'En attente · ' + pupil())}</div>`)
      break
    }
    case 'toggle': act({ type: 'toggleTask', i }); update(d.tasks[i].done ? 'Devoir terminé' : 'Devoir à faire'); break
    case 'addTask': form('Nouveau devoir', 'addTask', select('group', 'Classe', classes, k) + field('title', 'Mathématiques · Travail à faire') + area('Consignes') + field('date', 'À rendre le', 'date', '2026-12-15', 'min="2026-12-14"'), 'Publier le devoir'); break
    case 'addGrade': case 'editGrade': {
      const g = a === 'editGrade' ? d.grades[k][i] : null
      form('Mathématiques · ' + classes[k], action, field('label', 'Évaluation', 'text', g?.label || 'Devoir de synthèse') + d.students[k].map((n, h) => `<label class="between">${esc(n)}<input class="mark" type="number" inputmode="decimal" min="0" max="20" step=".25" name="g${h}" placeholder="/20" value="${g?.values[h] ?? ''}"></label>`).join('') + '<small>Laissez la case vide pour un élève non évalué.</small>', 'Publier les notes')
      break
    }
    case 'call': form('Appel · ' + classes[k], 'call', '<small>Mathématiques · Lundi 14 décembre</small>' + d.students[k].map((n, h) => { const val = d.attendance.find(t => t.id === h && t.date === '14 déc.' && t.k === k)?.state; return `<label class="between">${esc(n)}<select class="att" name="a${h}">${['Présent', 'Absent', 'En retard'].map(o => `<option ${o === val ? 'selected' : ''}>${o}</option>`).join('')}</select></label>` }).join(''), 'Valider l’appel'); break
    case 'justify': form('Justifier une absence ou un retard', action, area('Motif à transmettre à la direction'), 'Envoyer le motif'); break
    case 'validate': act({ type: 'validate', i }); update('Justification validée'); break
    case 'chat': viewChat(i); break
    case 'news': {
      const t = translate(d.news[i]); if (!t) return
      modal('Annonce de l’école', `<div class="stack"><small>Direction · ${esc(t.date)}</small><h2>${esc(t.title)}</h2><p>${esc(t.body)}</p>${d.news[i].title === 'Réunion parents-professeurs' && r === 0 ? btn('go:meet', 'Prendre rendez-vous') : ''}</div>`)
      break
    }
    case 'addNews': form('Nouvelle annonce', a, field('title', 'Titre') + area('Message à toute l’école'), 'Publier'); break
    case 'pay': {
      const info = row(box('wallet', 'green'), sn(i, 0), 'Décembre · ' + classes[i], pill(d.amounts[i] + ' DT'))
      if (d.fees[i]) modal('Reçu de démonstration', info + `<p>${schoolName()} · Réglé le 14 décembre 2026</p>`)
      else form('Paiement simulé', action, info + '<p>Aucune carte bancaire requise. Ce paiement est fictif.</p>', 'Confirmer · ' + d.amounts[i] + ' DT')
      break
    }
    case 'request': form('Demande de document', a, select('group', 'Élève', d.students.map(s => s[0]), k) + select('doc', 'Type de document', documentTypes), 'Envoyer la demande'); break
    case 'ready': act({ type: 'ready', i }); update('Document préparé'); break
    case 'doc': {
      const t = d.requests[i]; if (!t) return
      modal(esc(t.title), `<div class="stack"><h3>${[schoolName(), esc(info().city)].filter(Boolean).join(' · ')}</h3><p>La direction atteste que ${sn(t.k, 0)} ${t.title.startsWith('Certificat') ? 'fréquente la classe de' : 'est inscrit(e) en classe de'} ${classes[t.k]} pour l’année 2026 – 2027.</p><small>Exemple fictif · Sans valeur officielle</small></div>`)
      break
    }
    case 'book': form('Réunion du 19 décembre', a, select('group', 'Enfant', d.students.map(s => s[0]), k) + select('who', 'Avec', ['Inès Mansour · Mathématiques', 'Sami Ben Ali · Direction']) + select('slot', 'Heure', slots) + field('subject', 'Sujet'), 'Demander le rendez-vous'); break
    case 'approve': act({ type: 'approve', i }); update('Rendez-vous confirmé'); break
    case 'addStudent': form('Inscrire un élève', a, field('name', 'Prénom et nom') + select('group', 'Classe', classes, k), 'Inscrire'); break
    case 'student': modal(sn(k, i), row(box('school'), classes[k], 'Année 2026 – 2027') + row(box('person', 'green'), 'Absences et retards', abs().filter(a => a.id === i).length + ' incident(s)') + d.grades[k].map(g => r === 2 && g.s !== 0 ? '' : row(box(icons[g.s], colors[g.s]), subjects[g.s], esc(g.label), pill((g.values[i] ?? '–') + ' /20'))).join('')); break
    case 'staff': modal(teachers[i], row(box(icons[i], colors[i]), subjects[i], classes.join(' · ')) + classes.map((c, h) => row(box('calendar'), c, d.schedule[h].flat().filter(s => s === i).length + ' cours cette semaine', '', 'staffPlan:' + h)).join('') + (i === 0 ? btn('chat:2', 'Écrire un message', 'btn full') : '')); break
    case 'staffPlan': k = i; go('plan'); break
  }
}

document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) { if (drawer.open) drawer.close(); dispatch(b.dataset.a) } })

function invalid (el, message) {
  if (!el) return toast(message)
  el.setCustomValidity(message); el.reportValidity()
  const clear = () => el.setCustomValidity('')
  el.addEventListener('input', clear, { once: true }); el.addEventListener('change', clear, { once: true })
}

// Account forms talk to the server directly (they cannot work offline).
async function account (f, a, i, v) {
  const error = f.querySelector('.error'), submit = f.querySelector('button.btn'), label = submit?.textContent
  const show = m => { if (error) { error.textContent = m; error.hidden = false } else toast(m) }
  if (error) error.hidden = true
  if (a === 'signout') { logout(); return signedOut() }
  if (a === 'login' && (!v.username.trim() || !v.password)) return show('Saisissez votre identifiant et votre mot de passe.')
  if ((a === 'password' || a === 'firstPassword') && v.next !== v.again) return show('Les deux nouveaux mots de passe ne correspondent pas.')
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
    if (a === 'acct') { await setAccountPassword(i, v.pw.trim()); dispatch('accounts'); return toast('Mot de passe temporaire enregistré') }
  } catch (err) {
    if (err.status === 401 && a !== 'login') return
    show(err instanceof TypeError ? 'Connexion impossible. Vérifiez votre accès à Internet.' : err.message)
  } finally {
    if (submit?.isConnected) { submit.disabled = false; submit.textContent = label }
  }
}

document.addEventListener('submit', e => {
  e.preventDefault()
  const f = e.target, [a, x] = f.dataset.form.split(':'), i = +x, v = Object.fromEntries(new FormData(f))
  if (['login', 'firstPassword', 'password', 'acct', 'signout'].includes(a)) return account(f, a, i, v)
  for (const el of f.querySelectorAll('textarea,input[type=text]:not([data-optional])')) if (!el.value.trim()) return invalid(el, 'Ce champ est obligatoire.')
  for (const n in v) v[n] = v[n].trim()
  let ok = 'Enregistré'
  try {
    switch (a) {
      case 'exam': k = +v.group; act({ type: 'exam', group: k, sub: +v.sub || 0, date: v.date, time: v.time, topic: v.topic }); ok = 'Évaluation publiée'; break
      case 'remark': act({ type: 'remark', student: +v.student, text: v.text }); ok = 'Observation enregistrée'; break
      case 'complaint': k = +v.group; act({ type: 'complaint', group: k, title: v.title, text: v.text }); ok = 'Réclamation transmise'; break
      case 'ticket': act({ type: 'ticket', i, text: v.text }); ok = 'Réponse envoyée'; break
      case 'reset': act({ type: 'reset' }); k = 0; go('home'); toast('Démo réinitialisée'); return
      case 'chat': act({ type: 'chat', i, text: v.text }); viewChat(i); return
      case 'addTask': k = +v.group; act({ type: 'addTask', group: k, title: v.title, date: v.date, text: v.text }); filter = 0; ok = 'Devoir publié'; break
      case 'addGrade': case 'editGrade': act({ type: 'grade', i: a === 'editGrade' ? i : null, label: v.label, values: d.students[k].map((_, h) => v['g' + h] === '' ? null : +v['g' + h]) }); ok = 'Notes publiées'; break
      case 'call': act({ type: 'call', states: d.students[k].map((_, h) => v['a' + h]) }); ok = 'Appel enregistré'; break
      case 'justify': act({ type: 'justify', i, text: v.text }); ok = 'Motif transmis à la direction'; break
      case 'schedule': act({ type: 'schedule', day, subjects: d.schedule[k][day].map((_, h) => +v['s' + h]) }); ok = 'Planning publié'; break
      case 'addNews': act({ type: 'addNews', title: v.title, text: v.text }); ok = 'Annonce publiée'; break
      case 'pay': act({ type: 'pay', i }); ok = 'Paiement simulé enregistré'; break
      case 'request': k = +v.group; act({ type: 'request', group: k, doc: +v.doc }); ok = 'Demande envoyée'; break
      case 'book': act({ type: 'book', group: +v.group, who: +v.who, slot: +v.slot, subject: v.subject }); ok = 'Demande envoyée'; break
      case 'school': act({ type: 'school', name: v.name, city: v.city, year: v.year }); ok = 'Établissement mis à jour'; break
      case 'addStudent': k = +v.group; act({ type: 'addStudent', group: k, name: v.name }); ok = 'Élève inscrit'; break
    }
  } catch (err) {
    const target = a === 'book' && err.status === 409 ? f.elements.slot : /note/i.test(err.message) ? f.querySelector('.mark') : null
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
  if (ev.rejected) { render(); toast(ev.rejected) }
  badge.hidden = ev.online || !ev.pending
  badge.textContent = ev.pending + ' modification(s) en attente · hors ligne'
  if (!ev.remote) { if (page === 'settings') render(); return }
  k = Math.min(k, d.students.length - 1)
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
