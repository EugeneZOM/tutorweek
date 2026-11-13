import { addDays, parseDate } from './dates'
import type { AppData, Contact, DateStr, Student } from './types'

/** Contacts of a student, including the legacy free-text `contact` field. */
export function contactsOf(student: Student): Contact[] {
  if (student.contacts) return student.contacts
  if (!student.contact) return []
  const c = student.contact.trim()
  const legacy: Contact = { id: 'legacy', role: 'Батьки' }
  if (c.startsWith('@')) legacy.telegram = c.slice(1)
  else if (/^[+\d\s()-]{7,}$/.test(c)) legacy.phone = c
  else legacy.note = c
  return [legacy]
}

/** Student with the legacy contact moved into `contacts`. */
export function migrateContacts(student: Student): Student {
  return { ...student, contacts: contactsOf(student).map((c) => (c.id === 'legacy' ? { ...c, id: crypto.randomUUID().slice(0, 12) } : c)), contact: undefined }
}

/** Full years on a date. */
export function ageOn(birthday: DateStr, date: DateStr): number {
  const b = parseDate(birthday)
  const d = parseDate(date)
  let age = d.getFullYear() - b.getFullYear()
  if (d.getMonth() < b.getMonth() || (d.getMonth() === b.getMonth() && d.getDate() < b.getDate())) age--
  return age
}

function isLeap(y: number) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
}

/** The birthday's date in a given year (29 Feb → 28 Feb in non-leap years). */
export function birthdayInYear(birthday: DateStr, year: number): DateStr {
  const md = birthday.slice(5)
  if (md === '02-29' && !isLeap(year)) return `${year}-02-28`
  return `${year}-${md}`
}

export interface BirthdayEvent {
  key: string
  date: DateStr
  /** who has the birthday */
  name: string
  /** turning this age on `date` */
  age: number
  studentId: string
  studentName: string
  isStudent: boolean
  /** role of the contact (when not the student) */
  role?: string
}

/** Birthdays of active students and their contacts within [from, to]. */
export function birthdaysBetween(data: AppData, from: DateStr, to: DateStr): BirthdayEvent[] {
  const result: BirthdayEvent[] = []
  const years = new Set([Number(from.slice(0, 4)), Number(to.slice(0, 4))])
  const add = (birthday: DateStr | undefined, base: Omit<BirthdayEvent, 'date' | 'age' | 'key'>, keyBase: string) => {
    if (!birthday) return
    for (const y of years) {
      const date = birthdayInYear(birthday, y)
      if (date < from || date > to || date < birthday) continue
      result.push({ ...base, date, age: y - Number(birthday.slice(0, 4)), key: `${keyBase}-${y}` })
    }
  }
  for (const s of data.students) {
    if (s.archived) continue
    add(s.birthday, { name: s.name, studentId: s.id, studentName: s.name, isStudent: true }, s.id)
    for (const c of contactsOf(s)) {
      add(c.birthday, { name: c.name || c.role, studentId: s.id, studentName: s.name, isStudent: false, role: c.role }, `${s.id}-${c.id}`)
    }
  }
  return result.sort((a, b) => a.date.localeCompare(b.date) || Number(b.isStudent) - Number(a.isStudent))
}

export function upcomingBirthdays(data: AppData, today: DateStr, days: number): BirthdayEvent[] {
  return birthdaysBetween(data, today, addDays(today, days))
}

export function daysUntil(today: DateStr, date: DateStr): number {
  return Math.round((parseDate(date).getTime() - parseDate(today).getTime()) / 86400000)
}

export function yearsWord(n: number) {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return `${n} рік`
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return `${n} роки`
  return `${n} років`
}
