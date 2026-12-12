// Reference data shared by the app and the API server.
export const roles = ['Parent', 'Élève', 'Professeur', 'Administration']
export const roleShort = ['Parent', 'Élève', 'Prof', 'Admin']
export const subjects = [
  'Mathématiques', 'Français', 'Sciences', 'Arabe', 'Anglais',
  'Histoire-Géographie', 'Éducation islamique', 'Informatique', 'Éducation physique', 'Arts'
]
const palette = ['purple', 'blue', 'green', 'orange', 'rose']
const glyphs = ['math', 'book', 'science', 'pen', 'globe', 'school', 'star', 'settings', 'heart', 'pen']
export const color = s => palette[s % palette.length]
export const icon = s => glyphs[s % glyphs.length] || 'book'
export const days = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi']
export const times = ['08:00', '09:00', '10:15', '11:15', '14:00', '15:00']
export const end = ['09:00', '10:00', '11:15', '12:15', '15:00', '16:00']
export const documentTypes = ['Certificat de présence', 'Attestation d’inscription']
export const MIN_PASSWORD = 8
// Identity of the school; the administration edits it in Paramètres.
export const DEFAULT_SCHOOL = { name: 'Mon école', city: '', year: '2026 – 2027' }
// Dates (homework, attendance, payments…) follow the school's time zone.
export const TZ = 'Africa/Tunis'
