// Static reference data shared by the app and the API server.
export const roles = ['Parent', 'Élève', 'Professeur', 'Administration']
export const names = ['Amel Trabelsi', 'Youssef Trabelsi', 'Inès Mansour', 'Sami Ben Ali']
export const classes = ['6ᵉ A', '5ᵉ B']
export const subjects = ['Mathématiques', 'Français', 'Sciences', 'Arabe', 'Anglais', 'Histoire']
export const teachers = ['Inès Mansour', 'Sonia Jaziri', 'Mehdi Kefi', 'Aya Dridi', 'Sara Ben Ali', 'Anis Hamdi']
export const colors = ['purple', 'blue', 'green', 'orange', 'rose', 'purple']
export const icons = ['math', 'book', 'science', 'pen', 'globe', 'school']
export const days = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi']
export const times = ['08:00', '09:00', '10:15', '11:15', '14:00', '15:00']
export const end = ['09:00', '10:00', '11:15', '12:15', '15:00', '16:00']
export const slots = ['09:00', '09:20', '09:40', '10:00', '10:20', '10:40', '11:00']
export const documentTypes = ['Certificat de présence', 'Attestation d’inscription']
export const meals = [
  'Couscous aux légumes, poulet et orange',
  'Pâtes au thon, salade et pomme',
  'Riz aux légumes, dinde et yaourt',
  'Chorba, brick au four et clémentine',
  'Poisson au four, pommes de terre et fruit'
]
export const clubs = [
  ['Robotique', 'Mercredi · 14 h · Labo 2', 'science'],
  ['Théâtre', 'Jeudi · 16 h · Auditorium', 'star'],
  ['Arts plastiques', 'Samedi · 10 h · Atelier 1', 'pen']
]
// The demo school year is frozen on this day so the dataset stays coherent.
export const TODAY = '14 déc.'
// One account per profile; the index is the profile (role) number.
export const usernames = ['amel.trabelsi', 'youssef.trabelsi', 'ines.mansour', 'sami.benali']
export const MIN_PASSWORD = 8
// Identity of the school using the app; the administration edits it in Paramètres.
export const DEFAULT_SCHOOL = { name: 'Mon école', city: '', year: '2026 – 2027' }
