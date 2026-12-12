import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, ActionError } from '../shared/reducer.js'
import { initial } from '../shared/initial.js'
import { isoDay } from '../shared/model.js'

const DEV = { uid: 'dev' }
// A small school built only through actions, as the administration would.
function school () {
  let d = initial()
  const run = (action, ctx = DEV) => { d = apply(d, action, ctx) }
  run({ type: 'addClass', name: '6ᵉ A' })
  run({ type: 'addClass', name: '5ᵉ B' })
  run({ type: 'addUser', id: 'prof000001', role: 2, name: 'Inès Mansour', username: 'ines', subject: 0, classes: [0] })
  run({ type: 'addUser', id: 'eleve00001', role: 1, name: 'Youssef T.', username: 'youssef', k: 0 }) // creates the student
  run({ type: 'addStudent', k: 0, name: 'Nour G.' })
  run({ type: 'addStudent', k: 1, name: 'Meriem T.' })
  run({ type: 'addUser', id: 'parent0001', role: 0, name: 'Amel T.', username: 'amel', children: [{ k: 0, i: 0 }, { k: 1, i: 0 }] })
  run({ type: 'addUser', id: 'admin00001', role: 3, name: 'Direction', username: 'direction' })
  return { get d () { return d }, run }
}
const as = id => ({ uid: id })

test('a new school starts empty', () => {
  const d = initial()
  assert.deepEqual([d.users.length, d.classes.length, d.news.length, d.tasks.length], [0, 0, 0, 0])
})

test('accounts are created with their links', () => {
  const { d } = school()
  assert.deepEqual(d.students, [['Youssef T.', 'Nour G.'], ['Meriem T.']])
  assert.deepEqual(d.users.find(u => u.username === 'youssef'), { id: 'eleve00001', role: 1, name: 'Youssef T.', username: 'youssef', k: 0, i: 0 })
  assert.throws(() => apply(d, { type: 'addUser', id: 'x00000001', role: 0, name: 'X', username: 'amel' }, DEV), /déjà utilisé/)
  assert.throws(() => apply(d, { type: 'addUser', id: 'x00000001', role: 3, name: 'X', username: 'admin' }, DEV), /réservé/)
  assert.throws(() => apply(d, { type: 'addUser', id: 'x00000001', role: 1, name: 'X', username: 'xx1', k: 0, i: 0 }, DEV), /déjà un compte/)
})

test('only the administration manages the school', () => {
  const { d } = school()
  assert.throws(() => apply(d, { type: 'addClass', name: '4ᵉ' }, as('parent0001')), e => e.status === 403)
  assert.throws(() => apply(d, { type: 'addUser', id: 'y00000001', role: 3, name: 'Y', username: 'yy' }, as('prof000001')), e => e.status === 403)
  assert.ok(apply(d, { type: 'addNews', title: 'Rentrée', text: 'Bienvenue' }, as('admin00001')).news.length)
})

test('homework reaches the class families; done is tracked per student', () => {
  const s = school()
  s.run({ type: 'addTask', k: 0, title: 'Page 50', date: '2026-12-20', text: 'Ex. 1' }, as('prof000001'))
  assert.deepEqual(s.d.alerts[0].to.sort(), ['eleve00001', 'parent0001'])
  assert.equal(s.d.read.parent0001, false)
  s.run({ type: 'toggleTask', i: 0 }, as('eleve00001'))
  assert.deepEqual(s.d.tasks[0].done, { '0:0': true })
  // a teacher cannot work in a class they do not teach
  assert.throws(() => apply(s.d, { type: 'addTask', k: 1, title: 'x', date: '2026-12-20', text: 'y' }, as('prof000001')), e => e.status === 403)
})

test('parents act only for their own children', () => {
  const { d } = school()
  assert.ok(apply(d, { type: 'request', k: 1, i: 0, doc: 0 }, as('parent0001')).requests.length)
  assert.throws(() => apply(d, { type: 'request', k: 0, i: 1, doc: 0 }, as('parent0001')), e => e.status === 403)
})

test('grades use the teacher subject and are validated', () => {
  const s = school()
  assert.throws(() => apply(s.d, { type: 'grade', k: 0, label: 'DS', values: [] }, as('prof000001')), /au moins une note/)
  assert.throws(() => apply(s.d, { type: 'grade', k: 0, label: 'DS', values: [21] }, as('prof000001')))
  s.run({ type: 'grade', k: 0, label: 'DS', values: [15.3, null] }, as('prof000001'))
  assert.deepEqual(s.d.grades[0][0].values, [15.25, null])
  assert.equal(s.d.grades[0][0].s, 0)
})

test('attendance only records absences and lates, dated today', () => {
  const s = school()
  s.run({ type: 'call', k: 0, states: ['Absent', 'Présent'] }, as('prof000001'))
  assert.deepEqual(s.d.attendance.map(a => [a.id, a.state, a.date]), [[0, 'Absent', isoDay()]])
})

test('fees: a class amount, one payment per month', () => {
  const s = school()
  assert.throws(() => apply(s.d, { type: 'pay', k: 0, i: 0 }, as('parent0001')), /Aucun frais/)
  s.run({ type: 'classSettings', k: 0, name: '6ᵉ A', amount: 180 })
  s.run({ type: 'pay', k: 0, i: 0 }, as('parent0001'))
  assert.throws(() => apply(s.d, { type: 'pay', k: 0, i: 0 }, as('parent0001')), e => e.status === 409)
})

test('appointments cannot be double-booked', () => {
  const s = school()
  const a = { type: 'book', k: 0, i: 0, with: 'prof000001', date: '2099-01-10', time: '09:00', subject: 'Suivi' }
  s.run(a, as('parent0001'))
  assert.throws(() => apply(s.d, a, as('parent0001')), /déjà réservé/)
})

test('unknown accounts and actions are refused', () => {
  const { d } = school()
  assert.throws(() => apply(d, { type: 'silent' }, as('nobody')), e => e instanceof ActionError && e.status === 401)
  assert.throws(() => apply(d, { type: 'nope' }, DEV), /inconnue/)
})

test('state is not mutated in place', () => {
  const s = initial()
  apply(s, { type: 'addClass', name: 'A' }, DEV)
  assert.deepEqual(s, initial())
})
