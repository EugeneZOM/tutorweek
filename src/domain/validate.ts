import { t } from '../i18n'
import type { AppData, CollectionName, Student } from './types'

/**
 * Is a record from outside (a backup file) safe to store? Checks what the calculations and screens
 * rely on: one malformed record would otherwise break the whole app, on every synced device.
 * Extra fields are allowed, so data written by other versions still restores.
 */

type Fields = Record<string, unknown>
type Check = (v: unknown) => boolean

const text: Check = (v) => typeof v === 'string'
const number: Check = (v) => typeof v === 'number' && Number.isFinite(v)
const amount: Check = (v) => number(v) && (v as number) >= 0
// a day that exists: "2026-13-45" looks like a date but would break the calculations
const date: Check = (v) => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const parsed = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(v)
}
const time: Check = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)
const dateTime: Check = (v) => typeof v === 'string' && v[10] === 'T' && date(v.slice(0, 10)) && time(v.slice(11, 16))
const oneOf = (...list: unknown[]): Check => (v) => list.includes(v)
const optional = (check: Check): Check => (v) => v === undefined || v === null || check(v)
const listOf = (check: Check): Check => (v) => Array.isArray(v) && v.every(check)

const shape = (fields: Record<string, Check>): Check => (v) =>
  !!v && typeof v === 'object' && Object.entries(fields).every(([key, check]) => check((v as Fields)[key]))

// Earlier versions let a date field be saved empty and a price typed as "." (stored as null).
// The app copes with both, so a backup holding them must still restore.
const price = shape({ from: (v) => v === '' || date(v), amount: (v) => v === null || (typeof v === 'number' && !(v < 0)) })
const contact = shape({ id: text, role: text, name: optional(text), telegram: optional(text), phone: optional(text), birthday: optional(date) })

const topic = shape({ id: text, title: text, note: optional(text), order: number, doneAt: optional(date) })

const RECORDS: Record<CollectionName, Check> = {
  subjects: shape({ id: text, name: text, color: oneOf('indigo', 'sky', 'emerald', 'amber', 'rose', 'fuchsia', 'teal', 'orange') }),
  students: shape({
    id: text,
    name: text,
    prices: listOf(price),
    contact: optional(text),
    note: optional(text),
    phone: optional(text),
    telegram: optional(text),
    contacts: optional(listOf(contact)),
    endedAt: optional(date),
    birthday: optional(date),
  }),
  schedules: shape({ id: text, studentId: text, weekday: oneOf(1, 2, 3, 4, 5, 6, 7), time, duration: amount, from: optional(date), to: optional(date), subjectId: optional(text) }),
  lessons: shape({
    id: text,
    studentId: text,
    start: dateTime,
    duration: amount,
    status: oneOf('planned', 'done', 'cancelled', 'missed'),
    price: optional((v) => typeof v === 'number' && !(v < 0)),
    plannedStart: optional(dateTime),
    note: optional(text),
    scheduleId: optional(text),
    subjectId: optional(text),
  }),
  payments: shape({
    id: text,
    studentId: text,
    date,
    kind: oneOf('money', 'package', 'refund'),
    amount,
    lessonsCount: optional(amount),
    note: optional(text),
    packageId: optional(text),
  }),
  breaks: shape({ id: text, from: date, to: date, studentId: optional(text), reason: optional(text) }),
  notes: shape({ id: text, date: dateTime, text, studentId: optional(text) }),
  goals: shape({
    id: text,
    studentId: text,
    title: text,
    subjectId: optional(text),
    state: oneOf('now', 'next', 'done'),
    order: number,
    startedAt: optional(date),
    doneAt: optional(date),
    topics: listOf(topic),
  }),
}

export function isValidRecord(collection: CollectionName, record: unknown): boolean {
  return RECORDS[collection](record)
}

export interface BrokenRecord {
  collection: CollectionName
  /** undefined when the record cannot even be addressed */
  id?: string
  /** what the user can recognise it by */
  label: string
}

export function describeRecord(collection: CollectionName, record: unknown): BrokenRecord {
  const r = (record && typeof record === 'object' ? record : {}) as Fields
  const known = [r.name, r.title, r.text, r.date, r.start, r.from, r.id].find((v) => typeof v === 'string' && v !== '')
  return { collection, id: typeof r.id === 'string' ? r.id : undefined, label: String(known ?? '?').slice(0, 30) }
}

export function findBroken(data: Record<CollectionName, unknown[]>): BrokenRecord[] {
  return (Object.keys(RECORDS) as CollectionName[]).flatMap((c) => data[c].filter((r) => !isValidRecord(c, r)).map((r) => describeRecord(c, r)))
}

/** The first few labels, for a message. */
export function listLabels(records: BrokenRecord[]): string {
  return records.slice(0, 3).map((r) => `${r.label} (${t.failure.record[r.collection]})`).join(', ') + (records.length > 3 ? ', …' : '')
}

/** The student without whatever makes the record unreadable. */
export function repairStudent(record: unknown): Student {
  const r = { ...(record as Fields) }
  for (const key of ['contact', 'note', 'phone', 'telegram']) if (!optional(text)(r[key])) delete r[key]
  for (const key of ['endedAt', 'birthday']) if (!optional(date)(r[key])) delete r[key]
  if (!optional(listOf(contact))(r.contacts)) r.contacts = Array.isArray(r.contacts) ? r.contacts.filter(contact) : undefined
  return {
    ...r,
    name: text(r.name) ? r.name : '?',
    prices: Array.isArray(r.prices) ? r.prices.filter(price) : [],
    archived: !!r.archived,
  } as Student
}

/**
 * How to get past broken records. Students are never deleted: their payments and lessons would stay
 * behind, counted in the finances but shown nowhere. Everything else broken is removed.
 */
export function planRepair(data: AppData): { repair: Student[]; remove: BrokenRecord[] } {
  const broken = findBroken(data).filter((r) => r.id !== undefined)
  return {
    repair: data.students.filter((s) => !isValidRecord('students', s)).map(repairStudent),
    remove: broken.filter((r) => r.collection !== 'students'),
  }
}
