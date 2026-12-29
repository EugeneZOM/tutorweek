import { addDays, datePart } from './dates'
import { getOccurrences, scheduleLessonId, type Occurrence } from './occurrences'
import type { AppData, Break, DateStr, DateTimeStr, Lesson, Schedule, Student } from './types'

/** The weekly slots the student had when they stopped (to offer restoring them). */
export function previousSlots(data: AppData, student: Student): Schedule[] {
  const own = data.schedules.filter((s) => s.studentId === student.id)
  if (own.length === 0) return []
  // slots that were running on the last day (endedAt, or the latest `to` among them)
  const lastDay = student.endedAt ?? own.reduce<DateStr>((m, s) => (s.to && s.to > m ? s.to : m), '')
  // a slot still open that starts after the end is left over from an early archive: offer it too
  const active = own.filter((s) => (s.from <= lastDay ? !s.to || s.to >= lastDay : !!student.endedAt && !s.to))
  const seen = new Set<string>()
  return active
    .filter((s) => {
      const key = `${s.weekday}-${s.time}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort((a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time))
}

export interface ResumePlan {
  /** existing schedules to write: closed so nothing appears in the gap, or reopened when there is none */
  close: Schedule[]
  /** new schedules starting on the return date */
  create: Omit<Schedule, 'id'>[]
  student: Student
}

/**
 * Bring a student back: the gap between the last lesson and `resumeOn` stays empty,
 * optionally the previous weekly slots start again on `resumeOn`.
 */
export function planResume(data: AppData, student: Student, resumeOn: DateStr, restoreSlots: boolean): ResumePlan {
  const endDay = student.endedAt ?? addDays(resumeOn, -1)
  const close = data.schedules
    // one that starts inside the gap must not come alive and bill it; one that starts on the return date
    // or later keeps its own start
    .filter((s) => s.studentId === student.id && (!s.to || s.to > endDay) && (s.from <= endDay || (!!student.endedAt && s.from < resumeOn)))
    .map((s) => ({ ...s, to: endDay }))
  // back before (or right after) the end: there is no gap, so the old slots simply go on. New ones
  // would either bill the same days twice or start later than the chosen date.
  if (restoreSlots && student.endedAt && resumeOn <= addDays(student.endedAt, 1)) {
    const reopen = previousSlots(data, student).map(({ to: _to, ...slot }) => slot)
    return { close: reopen, create: [], student: { ...student, endedAt: undefined, archived: false } }
  }
  const create = restoreSlots
    ? previousSlots(data, student)
        .filter((s) => s.from <= endDay || s.from < resumeOn)
        .map(({ id: _id, to: _to, demo: _demo, ...rest }) => ({ ...rest, from: resumeOn }))
    : []
  return { close, create, student: { ...student, endedAt: undefined, archived: false } }
}

/**
 * Saved lessons that go together with a removed weekly slot: those still ahead that belonged to it
 * from today on, moved or changed. Past lessons stay, and so do a miss that is to be paid for and a
 * lesson rescheduled from an earlier week.
 */
export function lessonsToDrop(data: AppData, scheduleId: string, now: DateTimeStr): Lesson[] {
  const today = datePart(now)
  return data.lessons.filter(
    (l) =>
      l.scheduleId === scheduleId &&
      l.start > now &&
      l.status !== 'done' &&
      !(l.status === 'missed' && l.chargeMissed) &&
      datePart(l.plannedStart ?? l.start) >= today,
  )
}

/**
 * Today's lesson of a slot that is being removed, when it has already started: it happened, so it has
 * to be saved as a lesson of its own, or it would vanish together with the slot.
 */
export function lessonToKeep(data: AppData, schedule: Schedule, now: DateTimeStr): Lesson | undefined {
  const today = datePart(now)
  const id = scheduleLessonId(schedule.id, today)
  const o = getOccurrences(data, today, today, now).find((o) => o.id === id && !o.stored && !o.breakId && o.start <= now)
  if (!o) return undefined
  const { studentId, scheduleId, plannedStart, start, duration, status, subjectId } = o
  return { id, studentId, scheduleId, plannedStart, start, duration, status, subjectId }
}

export interface SlotRemoval {
  /** the slot closed as of yesterday, or null when nothing of it is left and it can be deleted */
  schedule: Schedule | null
  save: Lesson[]
  remove: string[]
}

/** Everything that removing a weekly slot writes. */
export function planSlotRemoval(data: AppData, schedule: Schedule, now: DateTimeStr): SlotRemoval {
  const today = datePart(now)
  const remove = lessonsToDrop(data, schedule.id, now).map((l) => l.id)
  const happened = lessonToKeep(data, schedule, now)
  const save = happened ? [happened] : []
  const closed = schedule.from >= today ? null : { ...schedule, to: addDays(today, -1) }
  // saved lessons take the subject from their slot: hand it over before the slot is deleted
  if (!closed && schedule.subjectId) {
    for (const l of data.lessons) {
      if (l.scheduleId === schedule.id && !l.subjectId && !remove.includes(l.id)) save.push({ ...l, subjectId: schedule.subjectId })
    }
  }
  return { schedule: closed, save, remove }
}

/** Would the slot still produce this lesson if its saved copy were deleted? */
export function stillScheduled(data: AppData, lesson: { studentId: string; scheduleId?: string; plannedStart?: DateTimeStr; start: DateTimeStr }): boolean {
  const slot = data.schedules.find((s) => s.id === lesson.scheduleId)
  if (!slot) return false
  const day = datePart(lesson.plannedStart ?? lesson.start)
  const ended = data.students.find((s) => s.id === lesson.studentId)?.endedAt
  // slots saved by an earlier version may have no start date
  return (!slot.from || day >= slot.from) && (!slot.to || day <= slot.to) && (!ended || day <= ended)
}

const takesPlace = (o: Occurrence) => o.effectiveStatus !== 'cancelled' && o.effectiveStatus !== 'paused'

/** Does the student already have a lesson that day? */
export function hasLessonOn(occurrences: Occurrence[], day: DateStr): boolean {
  return occurrences.some((o) => datePart(o.start) === day && takesPlace(o))
}

/**
 * The day a new weekly slot starts by default: today, unless today's lesson has already started. Then the
 * new slot is most likely a new time for it, and starting today would bill the day twice.
 */
export function defaultSlotStart(occurrences: Occurrence[], now: DateTimeStr): DateStr {
  const today = datePart(now)
  return occurrences.some((o) => datePart(o.start) === today && o.start <= now && takesPlace(o)) ? addDays(today, 1) : today
}

/**
 * What "the student is away" does to a saved lesson, which would otherwise override the break.
 * `drop`: the schedule brings it back as paused. `cancel`: keep it, with its price and note, but not billed.
 */
export function breakEffect(data: AppData, lessonId: string, from: DateStr, to: DateStr): 'drop' | 'cancel' | 'none' {
  const l = data.lessons.find((x) => x.id === lessonId)
  if (!l || (l.status !== 'planned' && l.status !== 'done')) return 'none'
  const day = datePart(l.start)
  if (day < from || day > to) return 'none'
  const slot = data.schedules.find((s) => s.id === l.scheduleId)
  const untouched = l.price === undefined && !l.note && (!l.subjectId || l.subjectId === slot?.subjectId) && l.duration === slot?.duration
  // a moved lesson is never dropped: it would come back on its old day, outside the pause
  const moved = !!l.plannedStart && l.plannedStart !== l.start
  return untouched && !moved && stillScheduled(data, l) ? 'drop' : 'cancel'
}

const covers = (b: Break, studentId: string, day: DateStr) =>
  (!b.studentId || b.studentId === studentId) && day >= b.from && day <= b.to

/**
 * The lessons to write when a pause is removed or its days change (`next`, absent when removed). A lesson
 * it had cancelled is planned again, unless it or another pause still covers the day.
 */
export function lessonsReleased(data: AppData, breakId: string, next?: Break): Lesson[] {
  const breaks = data.breaks.filter((b) => b.id !== breakId)
  if (next) breaks.unshift(next)
  return data.lessons.flatMap((l): Lesson[] => {
    if (l.pausedBy !== breakId || l.status !== 'cancelled') return []
    const holder = breaks.find((b) => covers(b, l.studentId, datePart(l.start)))
    if (holder?.id === breakId) return []
    // finished since: there is nothing to bring back
    const endedAt = data.students.find((s) => s.id === l.studentId)?.endedAt
    if (endedAt && datePart(l.start) > endedAt) return []
    return [holder ? { ...l, pausedBy: holder.id } : { ...l, status: 'planned', pausedBy: undefined }]
  })
}

/**
 * When studies end, lessons after that day stop being the pause's: otherwise removing the pause after
 * a later return would bill them inside the gap. Returns the lessons to write.
 */
export function lessonsToDetach(data: AppData, studentId: string, end: DateStr): Lesson[] {
  return data.lessons
    .filter((l) => l.studentId === studentId && l.pausedBy && datePart(l.start) > end)
    .map((l) => ({ ...l, pausedBy: undefined }))
}

/**
 * The saved, still planned lessons a new or widened pause covers: without this they would override it
 * and be billed. Days the pause already had are left alone ("the lesson happens anyway").
 */
export function lessonsUnderBreak(data: AppData, pause: Omit<Break, 'id'>, previous?: Break): { drop: string[]; cancel: Lesson[] } {
  const result = { drop: [] as string[], cancel: [] as Lesson[] }
  for (const l of data.lessons) {
    if (l.status !== 'planned' || (pause.studentId && l.studentId !== pause.studentId)) continue
    const day = datePart(l.start)
    if (previous && day >= previous.from && day <= previous.to) continue
    // saved on a day another pause already covers: it was meant to happen
    if (data.breaks.some((b) => b.id !== previous?.id && covers(b, l.studentId, day))) continue
    const effect = breakEffect(data, l.id, pause.from, pause.to)
    if (effect === 'drop') result.drop.push(l.id)
    else if (effect === 'cancel') result.cancel.push({ ...l, status: 'cancelled' })
  }
  return result
}
