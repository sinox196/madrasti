// A new school starts empty: the administration creates classes and accounts.
import { DEFAULT_SCHOOL } from './constants.js'

export const initial = () => ({
  v: 2,
  seq: 0, // id counter for records that need a stable id (clubs)
  school: { ...DEFAULT_SCHOOL },
  users: [], // { id, role, name, username, k, i (élève), children: [{k,i}] (parent), subject, classes (prof) }
  classes: [], // class names; a class index is called k
  students: [], // students[k] = names; a student is (k, i)
  amounts: [], // monthly fee per class (DT)
  schedule: [], // schedule[k][day] = 6 slots, subject index or -1
  grades: [], // grades[k] = [{ s, label, values: [per student], date, by }]
  tasks: [], // { k, s, title, date, desc, by, done: { 'k:i': true } }
  exams: [],
  attendance: [], // { k, id, s, date, state, reason, valid }
  remarks: [],
  payments: [], // { k, i, month, amount, date, by }
  news: [],
  messages: [], // { from, to, text, at, seen }
  alerts: [], // { title, to: [user ids], date }
  read: {}, silent: {}, private: {}, // per user id
  appointments: [], requests: [], complaints: [],
  lunch: ['', '', '', '', ''],
  meals: {}, // 'k:i' -> [booked per weekday]
  clubList: [], // { id, name, when }
  clubs: {}, // 'k:i' -> { clubId: true }
  transport: { line: '', stops: [] } // stops: { name, am, pm }
})
