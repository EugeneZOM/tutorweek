import { addDays, datePart } from './dates'
import { getOccurrences, scheduleLessonId } from './occurrences'
import type { AppData, DateStr, DateTimeStr, Lesson, Schedule, Student } from './types'

/** The weekly slots the student had when they stopped (to offer restoring them). */
export function previousSlots(data: AppData, student: Student): Schedule[] {
  const own = data.schedules.filter((s) => s.studentId === student.id)
  if (own.length === 0) return []
  // slots that were running on the last day (endedAt, or the latest `to` among them)
  const lastDay = student.endedAt ?? own.reduce<DateStr>((m, s) => (s.to && s.to > m ? s.to : m), '')
  const active = own.filter((s) => s.from <= lastDay && (!s.to || s.to >= lastDay))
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
  /** existing schedules to close (so nothing appears between the end and the return) */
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
    .filter((s) => s.studentId === student.id && (!s.to || s.to > endDay) && s.from <= endDay)
    .map((s) => ({ ...s, to: endDay }))
  const create = restoreSlots
    ? previousSlots(data, student).map(({ id: _id, to: _to, demo: _demo, ...rest }) => ({ ...rest, from: resumeOn }))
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
  return day >= slot.from && (!slot.to || day <= slot.to) && (!ended || day <= ended)
}
