import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, ActionError } from '../shared/reducer.js'
import { initial } from '../shared/initial.js'

const P = 0, S = 1, PROF = 2, ADMIN = 3

test('teacher assigns homework and the family is notified', () => {
  const d = apply(initial(), { type: 'addTask', group: 0, title: 'Page 50', date: '2026-12-18', text: 'Ex. 1' }, { r: PROF, k: 0 })
  assert.equal(d.tasks[0].title, 'Page 50')
  assert.deepEqual(d.alerts[0].to, [0, 1])
  assert.equal(d.read[S], false)
})

test('state is not mutated in place', () => {
  const s = initial()
  apply(s, { type: 'silent' }, { r: P, k: 0 })
  assert.deepEqual(s, initial())
})

test('profiles cannot run actions outside their role', () => {
  assert.throws(() => apply(initial(), { type: 'addNews', title: 'x', text: 'y' }, { r: P, k: 0 }), e => e instanceof ActionError && e.status === 403)
})

test('appointment slots cannot be double-booked', () => {
  const once = apply(initial(), { type: 'book', group: 0, who: 0, slot: 2, subject: 'Suivi' }, { r: P, k: 0 })
  assert.throws(() => apply(once, { type: 'book', group: 1, who: 1, slot: 2, subject: 'Autre' }, { r: P, k: 1 }), /déjà réservé/)
})

test('grades are validated and rounded to quarter points', () => {
  assert.throws(() => apply(initial(), { type: 'grade', label: 'DS', values: [] }, { r: PROF, k: 0 }), /au moins une note/)
  assert.throws(() => apply(initial(), { type: 'grade', label: 'DS', values: [21] }, { r: PROF, k: 0 }))
  const d = apply(initial(), { type: 'grade', label: 'DS', values: [15.3, null] }, { r: PROF, k: 0 })
  assert.deepEqual(d.grades[0][0].values.slice(0, 2), [15.25, null])
})

test('text is trimmed, length-limited and required', () => {
  assert.throws(() => apply(initial(), { type: 'addNews', title: '   ', text: 'y' }, { r: ADMIN, k: 0 }), /obligatoire/)
  const d = apply(initial(), { type: 'addNews', title: 'x'.repeat(300), text: 'y' }, { r: ADMIN, k: 0 })
  assert.equal(d.news[0].title.length, 90)
})

test('out-of-range indexes are rejected', () => {
  assert.throws(() => apply(initial(), { type: 'validate', i: 99 }, { r: ADMIN, k: 0 }))
  assert.throws(() => apply(initial(), { type: 'silent' }, { r: 9, k: 0 }))
})

test('only the administration can reset the demo data', () => {
  assert.throws(() => apply(initial(), { type: 'reset' }, { r: P, k: 0 }), e => e.status === 403)
  const d = apply(apply(initial(), { type: 'pay', i: 0 }, { r: P, k: 0 }), { type: 'reset' }, { r: ADMIN, k: 0 })
  assert.deepEqual(d, initial())
})

test('the administration names the school, and a reset keeps that name', () => {
  assert.throws(() => apply(initial(), { type: 'school', name: 'X' }, { r: P, k: 0 }), e => e.status === 403)
  assert.throws(() => apply(initial(), { type: 'school', name: '  ' }, { r: ADMIN, k: 0 }), /obligatoire/)
  const named = apply(initial(), { type: 'school', name: 'École Ibn Khaldoun', city: 'Tunis', year: '2026 – 2027' }, { r: ADMIN, k: 0 })
  assert.equal(named.school.name, 'École Ibn Khaldoun')
  assert.equal(apply(named, { type: 'reset' }, { r: ADMIN, k: 0 }).school.city, 'Tunis')
})
