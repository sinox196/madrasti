// Seed data for a demo school. The school's name, city and year are settings.
import { DEFAULT_SCHOOL } from './constants.js'

export const initial = () => ({
  school: { ...DEFAULT_SCHOOL },
  students: [
    ['Youssef Trabelsi', 'Nour Gharbi', 'Elyes Jebali', 'Aziz Kallel', 'Lina Chebbi'],
    ['Meriem Trabelsi', 'Rayane Ayadi', 'Selim Ben Ali', 'Hana Feki']
  ],
  grades: [[16, 15, 18, 14, 16], [14, 17, 15, 16, 18]].map(arr =>
    arr.map((g, i) => ({ s: i, label: 'Contrôle continu', values: [g, 14, 16, 15, 18], date: (11 - i) + ' déc.' }))
  ),
  tasks: [
    { k: 0, s: 0, title: 'Exercices 4, 5 et 6, page 42', date: '2026-12-15', desc: 'Résoudre les problèmes de fractions dans le cahier. Détailler chaque étape du calcul.' },
    { k: 0, s: 1, title: 'Lire le chapitre 3 du Petit Prince', date: '2026-12-16', desc: 'Préparer un résumé de cinq lignes et relever trois mots nouveaux.' },
    { k: 0, s: 2, title: 'Réviser le cycle de l’eau', date: '2026-12-17', desc: 'Dessiner un schéma et identifier les différentes transformations de l’eau.' },
    { k: 1, s: 3, title: 'Préparer la dictée', date: '2026-12-16', desc: 'Relire la page 24.' },
    { k: 1, s: 0, title: 'Poser les divisions, page 31', date: '2026-12-15', desc: 'Faire les trois premières opérations.' },
    { k: 0, s: 3, title: 'Relire le texte de la leçon 4', date: '2026-12-14', done: true }
  ],
  attendance: [
    { k: 0, id: 0, date: '10 déc.', state: 'Absent', reason: '' },
    { k: 0, id: 2, date: '14 déc.', state: 'En retard', reason: '' }
  ],
  fees: [false, false],
  amounts: [180, 160],
  news: [
    {
      ar: ['اجتماع الأولياء والمعلّمين', 'السبت 19 ديسمبر بداية من الساعة التاسعة صباحًا في القاعة متعدّدة الاختصاصات. يمكنكم حجز موعد عبر التطبيق.'],
      title: 'Réunion parents-professeurs',
      body: 'Samedi 19 décembre à partir de 9 h dans la salle polyvalente. Réservez un créneau dans la rubrique Rendez-vous.',
      date: '11 déc.'
    },
    {
      ar: ['زيارة المتحف', 'ستنظّم المدرسة زيارة لفائدة تلاميذ الخامسة والسادسة يوم 18 ديسمبر على الساعة التاسعة صباحًا. الرجاء إحضار وجبة خفيفة وقارورة ماء.'],
      title: 'Sortie au musée',
      body: 'La sortie des classes de 5ᵉ et 6ᵉ aura lieu le 18 décembre à 9 h. Prévoir un goûter et une bouteille d’eau.',
      date: '9 déc.'
    }
  ],
  messages: [
    { from: 2, to: 0, text: 'Bonjour Amel, Youssef a bien progressé en calcul mental. Bravo pour son travail !' },
    { from: 3, to: 0, text: 'Les réservations pour la réunion du 19 décembre sont ouvertes.' }
  ],
  read: [false, false, false, false],
  appointments: [],
  requests: [],
  schedule: [
    [[0, 1, 2, 3, 4], [3, 2, 0, 4, 5], [1, 0, 3, 2], [4, 1, 5, 0, 3], [0, 3, 4, 1], [2, 1]],
    [[3, 4, 0, 1, 2], [0, 1, 5, 3], [3, 2, 0, 4], [0, 3, 4, 1], [1, 0, 2, 5], [3, 0]]
  ],
  alerts: [],
  complaints: [],
  meals: [[], []],
  clubs: [[], []],
  silent: [],
  private: [],
  arabic: [],
  exams: [
    { k: 0, s: 0, date: '2026-12-16', time: '08:00', topic: 'Fractions et décimaux' },
    { k: 0, s: 1, date: '2026-12-17', time: '09:00', topic: 'Compréhension de texte' },
    { k: 1, s: 0, date: '2026-12-17', time: '08:00', topic: 'Division et multiplication' }
  ],
  remarks: [
    { id: 0, k: 0, by: 'Inès Mansour', date: '11 déc.', text: 'Bonne participation en classe et bel esprit d’équipe.' },
    { id: 0, k: 1, by: 'Inès Mansour', date: '9 déc.', text: 'Travail soigné et régulier.' }
  ]
})
