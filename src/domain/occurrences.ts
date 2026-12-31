import { addDays, addMinutes, combine, datePart, weekday } from './dates'
import type { AppData, Break, DateStr, DateTimeStr, EffectiveStatus, Lesson, LessonStatus, Schedule, Student } from './types'

/** A lesson as shown and billed: either a stored Lesson or a virtual one generated from a schedule. */
export interface Occurrence {
  id: string
  studentId: string
  scheduleId?: string
  plannedStart?: DateTimeStr
  start: DateTimeStr
  end: DateTimeStr
  duration: number
  status: LessonStatus
  /** Status after applying breaks and "past planned lessons count as done". */
  effectiveStatus: EffectiveStatus
  /** The break this scheduled lesson falls into (then effectiveStatus = 'paused'). */
  breakId?: string
  /** Billed and counted as earned: given lessons and paid misses. */
  charged: boolean
  price: number
  /** made free by hand, although the student has a price */
  free?: boolean
  note?: string
  subjectId?: string
  /** true if there is a Lesson document behind it */
  stored: boolean
  /** true if start differs from the schedule's planned start */
  moved: boolean
}

/** Saved on a lesson that has no subject although its weekly day does (the stores drop empty strings). */
export const NO_SUBJECT = 'none'

export function scheduleLessonId(scheduleId: string, date: DateStr): string {
  return `${scheduleId}_${date}`
}

export function priceAt(student: Student | undefined, date: DateStr): number {
  // unusable amounts (once possible from a half-typed field) are passed over, as if never entered
  const sorted = (student?.prices.filter((p) => Number.isFinite(p.amount)) ?? []).sort((a, b) => a.from.localeCompare(b.from))
  if (sorted.length === 0) return 0
  let price = sorted[0].amount
  for (const p of sorted) if (p.from <= date) price = p.amount
  return price
}

export function currentPrice(student: Student | undefined, date: DateStr): number {
  return priceAt(student, date)
}

/**
 * The price to save with a lesson held on `date`; undefined follows the student's price for that day.
 * `own` is the price already saved with the lesson, `typed` the price field, or null if left alone.
 */
export function priceToSave(student: Student | undefined, date: DateStr, own: number | undefined, typed: string | null): number | undefined {
  // an empty or half-typed field changes nothing
  const entered = typed !== null && typed.trim() !== '' && Number.isFinite(Number(typed)) ? Number(typed) : own
  return Number.isFinite(entered) && entered !== priceAt(student, date) ? entered : undefined
}

/**
 * The price history after "`amount` from `from` on": it replaces the changes made since that day. Changes
 * scheduled for the future stay (they are listed, and can be removed).
 */
export function withPrice(prices: Student['prices'], from: DateStr, amount: number, today: DateStr): Student['prices'] {
  const replaced = (d: DateStr) => d === from || (d > from && d <= today)
  return [...prices.filter((p) => !replaced(p.from)), { from, amount }]
}

/** Lessons that are billed: given ones and misses marked as paid. */
export function isCharged(o: Occurrence): boolean {
  return o.charged
}

/** Break covering the date for this student (own break wins over the tutor's vacation). */
export function breakFor(breaks: Break[], studentId: string, date: DateStr): Break | undefined {
  let general: Break | undefined
  for (const b of breaks) {
    if (date < b.from || date > b.to) continue
    if (b.studentId === studentId) return b
    if (!b.studentId) general = b
  }
  return general
}

function effective(status: LessonStatus, start: DateTimeStr, end: DateTimeStr, now: DateTimeStr): LessonStatus {
  // a lesson that has not started can't have been given, whatever was saved
  if (status === 'done' && start > now) return 'planned'
  return status === 'planned' && end <= now ? 'done' : status
}

function fromLesson(l: Lesson, student: Student | undefined, now: DateTimeStr, scheduleSubject?: string): Occurrence {
  const end = addMinutes(l.start, l.duration)
  return {
    id: l.id,
    studentId: l.studentId,
    scheduleId: l.scheduleId,
    plannedStart: l.plannedStart,
    start: l.start,
    end,
    duration: l.duration,
    status: l.status,
    effectiveStatus: effective(l.status, l.start, end, now),
    charged: effective(l.status, l.start, end, now) === 'done' || (l.status === 'missed' && !!l.chargeMissed && l.start <= now),
    // an unusable stored price (once possible from a half-typed field) counts as not set
    price: Number.isFinite(l.price) ? l.price! : priceAt(student, datePart(l.start)),
    ...(l.price === 0 && priceAt(student, datePart(l.start)) > 0 && { free: true }),
    note: l.note,
    subjectId: l.subjectId === NO_SUBJECT ? undefined : (l.subjectId ?? scheduleSubject),
    stored: true,
    moved: !!l.plannedStart && l.plannedStart !== l.start,
  }
}

/**
 * All lessons whose (actual) start falls within [from, to] (inclusive dates),
 * sorted by start time.
 */
export function getOccurrences(
  data: AppData,
  from: DateStr,
  to: DateStr,
  now: DateTimeStr,
): Occurrence[] {
  const students = new Map(data.students.map((s) => [s.id, s]))
  const lessonIds = new Set(data.lessons.map((l) => l.id))
  // A lesson saved under a weekly day that has since ended or gone still stands for its time: without this
  // a day started again (a new id) would repeat it
  const slotEnds = new Map(data.schedules.map((s) => [s.id, s.to]))
  const orphaned = new Set(
    data.lessons.flatMap((l) => {
      if (!l.scheduleId || !l.plannedStart) return []
      const to = slotEnds.get(l.scheduleId)
      return !slotEnds.has(l.scheduleId) || (to && to < datePart(l.plannedStart)) ? [`${l.studentId}|${l.plannedStart}`] : []
    }),
  )
  const legacyEnd = legacyArchiveEnds(data)
  const result: Occurrence[] = []

  for (const s of data.schedules) {
    const student = students.get(s.studentId)
    if (!student) continue
    // saved by an early version without a start: the student's own first record, not anyone's
    const start = s.from || (firstRecord(data, s.studentId) ?? from)
    let d = start > from ? start : from
    // studies ended (or archived by an older version without a date): no lessons after that day
    const studentEnd = student.endedAt ?? (student.archived ? (legacyEnd.get(student.id) ?? datePart(now)) : undefined)
    let last = s.to && s.to < to ? s.to : to
    if (studentEnd && studentEnd < last) last = studentEnd
    // jump to the first matching weekday
    d = addDays(d, (s.weekday - weekday(d) + 7) % 7)
    for (; d <= last; d = addDays(d, 7)) {
      const id = scheduleLessonId(s.id, d)
      if (lessonIds.has(id)) continue
      const start = combine(d, s.time)
      if (orphaned.has(`${s.studentId}|${start}`)) continue
      const end = addMinutes(start, s.duration)
      const brk = breakFor(data.breaks, s.studentId, d)
      result.push({
        id,
        studentId: s.studentId,
        scheduleId: s.id,
        plannedStart: start,
        start,
        end,
        duration: s.duration,
        status: 'planned',
        effectiveStatus: brk ? 'paused' : effective('planned', start, end, now),
        charged: !brk && end <= now,
        breakId: brk?.id,
        price: priceAt(student, d),
        subjectId: s.subjectId,
        stored: false,
        moved: false,
      })
    }
  }

  const scheduleSubjects = new Map(data.schedules.map((s) => [s.id, s.subjectId]))
  for (const l of data.lessons) {
    const d = datePart(l.start)
    if (d < from || d > to) continue
    result.push(fromLesson(l, students.get(l.studentId), now, l.scheduleId ? scheduleSubjects.get(l.scheduleId) : undefined))
  }

  return result.sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id))
}

/**
 * Students archived by an early version had no end date. Their lessons stop at their last recorded
 * activity (a payment or a saved lesson) instead of running on until today.
 */
function legacyArchiveEnds(data: AppData): Map<string, DateStr> {
  const result = new Map<string, DateStr>()
  const legacy = new Set(data.students.filter((s) => s.archived && !s.endedAt).map((s) => s.id))
  if (legacy.size === 0) return result
  const bump = (id: string, d: DateStr) => {
    if (legacy.has(id) && (!result.has(id) || d > result.get(id)!)) result.set(id, d)
  }
  for (const p of data.payments) bump(p.studentId, p.date)
  for (const l of data.lessons) bump(l.studentId, datePart(l.start))
  return result
}

/**
 * A student archived by an early version, with the end of studies that is implied for them written
 * down (today if there is no activity to go by). Lifting the archive without it would bill every week
 * since.
 */
export function settleEnd(data: AppData, student: Student, today: DateStr): Student {
  if (!student.archived || student.endedAt) return student
  return { ...student, endedAt: legacyArchiveEnds(data).get(student.id) ?? today }
}

/**
 * Weekly days saved by an early version without a start, with the start implied for them written down.
 * Left implied, it would move with every payment recorded or removed, and the debt with it.
 */
export function settledStarts(data: AppData, today: DateStr): Schedule[] {
  return data.schedules.filter((s) => !s.from).map((s) => ({ ...s, from: firstRecord(data, s.studentId) ?? earliestDate(data, today) }))
}

function firstRecord(data: AppData, studentId: string): DateStr | undefined {
  const own = <T extends { studentId?: string }>(list: T[]) => list.filter((x) => x.studentId === studentId)
  const dates = [...own(data.schedules).map((s) => s.from), ...own(data.lessons).map((l) => datePart(l.start)), ...own(data.payments).map((p) => p.date)]
  return dates.filter(Boolean).sort()[0]
}

/** Earliest date anything could have happened — the start of the billing timeline. */
export function earliestDate(data: AppData, fallback: DateStr): DateStr {
  let min = fallback
  for (const s of data.schedules) if (s.from < min) min = s.from
  for (const l of data.lessons) if (datePart(l.start) < min) min = datePart(l.start)
  for (const p of data.payments) if (p.date < min) min = p.date
  return min
}

/** Lessons overlapping the given one (same time window), excluding cancelled/missed. */
export function findOverlaps(occurrences: Occurrence[], target: { id: string; start: DateTimeStr; end: DateTimeStr }) {
  return occurrences.filter(
    (o) =>
      o.id !== target.id &&
      (o.effectiveStatus === 'planned' || o.effectiveStatus === 'done') &&
      o.start < target.end &&
      target.start < o.end,
  )
}

/** A lesson that actually happens (or will): given, planned or a paid miss. */
export function isActiveLesson(o: Occurrence): boolean {
  return o.charged || o.effectiveStatus === 'planned' || o.effectiveStatus === 'done'
}

/** First and last real lesson of a student (occurrences sorted by start). */
export function lessonSpan(occurrences: Occurrence[]): { first?: Occurrence; last?: Occurrence } {
  let first: Occurrence | undefined
  let last: Occurrence | undefined
  for (const o of occurrences) {
    if (!isActiveLesson(o)) continue
    if (!first) first = o
    last = o
  }
  return { first, last }
}
