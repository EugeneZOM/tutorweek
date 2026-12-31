import { addDays, datePart, timePart, weekday } from './dates'
import { buildLedger } from './ledger'
import { getOccurrences, scheduleLessonId, type Occurrence } from './occurrences'
import type { AppData, Break, CollectionName, DateStr, DateTimeStr, Lesson, Schedule, Student } from './types'

/** The weekly slots the student had when they stopped (to offer restoring them). */
export function previousSlots(data: AppData, student: Student, wanted: (s: Schedule) => boolean = () => true): Schedule[] {
  const own = data.schedules.filter((s) => s.studentId === student.id && !s.removed)
  if (own.length === 0) return []
  // slots that were running on the last day (endedAt, or the latest `to` among them)
  const lastDay = student.endedAt ?? own.reduce<DateStr>((m, s) => (s.to && s.to > m ? s.to : m), '')
  // one that starts after the end (still open: left over from an early archive; closed on the end: it had
  // not started yet) is offered too
  const active = own.filter(
    (s) => ((s.from ?? '') <= lastDay ? !s.to || s.to >= lastDay : !!student.endedAt && (!s.to || s.to === student.endedAt)) && wanted(s),
  )
  const seen = new Set<string>()
  return active
    // of two at the same time the newer one, whatever order the data comes in
    .sort((a, b) => (b.from ?? '').localeCompare(a.from ?? '') || a.id.localeCompare(b.id))
    .filter((s) => {
      const key = `${s.weekday}-${s.time}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort((a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time))
}

/** Those of them that a return on `resumeOn` would start again (a later day keeps its own start). */
export function restorableSlots(data: AppData, student: Student, resumeOn: DateStr): Schedule[] {
  const endDay = student.endedAt ?? addDays(resumeOn, -1)
  // a day added for the same time that starts right on the return date leaves nothing to restore
  const replaced = (s: Schedule) =>
    !!student.endedAt &&
    data.schedules.some((n) => n.studentId === student.id && !n.to && n.from > endDay && n.from === resumeOn && n.weekday === s.weekday && n.time === s.time)
  // one that had not started when studies ended keeps its own start date
  return previousSlots(data, student, (s) => ((s.from ?? '') <= endDay || (s.from ?? '') < resumeOn || s.to === student.endedAt) && !replaced(s))
}

export interface ResumePlan {
  /** existing schedules to write: closed so nothing appears in the gap, or reopened when there is none */
  close: Schedule[]
  /** new schedules starting on the return date */
  create: Omit<Schedule, 'id'>[]
  student: Student
  /** lessons to write: a pause must no longer bring these back */
  detach: Lesson[]
}

/**
 * Bring a student back: the gap between the last lesson and `resumeOn` stays empty,
 * optionally the previous weekly slots start again on `resumeOn`.
 */
export function planResume(data: AppData, student: Student, resumeOn: DateStr, restoreSlots: boolean): ResumePlan {
  return withoutDoubles(data, student, resumeOn, resumePlan(data, student, resumeOn, restoreSlots))
}

/**
 * Of two days left open at the same time only the later one goes on: both would bill every week twice.
 * A day added after the end and removed again gives way to the one that goes on: only the end kept it hidden.
 */
function withoutDoubles(data: AppData, student: Student, resumeOn: DateStr, plan: ResumePlan): ResumePlan {
  const open = [...data.schedules.filter((s) => s.studentId === student.id && !plan.close.some((c) => c.id === s.id)), ...plan.close, ...plan.create]
    .filter((s) => !s.to)
    .sort((a, b) => (a.from ?? '').localeCompare(b.from ?? ''))
  const endDay = student.endedAt ?? addDays(resumeOn, -1)
  const close = [...plan.close]
  let create = plan.create
  open.forEach((s, i) => {
    const next = open.slice(i + 1).find((n) => n.weekday === s.weekday && n.time === s.time)
    if (!next) return
    // what both have billed until the end stays (one without a start, from an early version, had begun by then)
    const closed = { ...s, to: next.from > endDay ? addDays(next.from, -1) : endDay }
    if (!('id' in s)) create = create.map((c) => (c === s ? closed : c))
    else {
      const at = close.findIndex((c) => c.id === s.id)
      if (at >= 0) close[at] = closed as Schedule
      else close.push(closed as Schedule)
    }
  })
  const untouched = data.schedules.filter((s) => s.studentId === student.id && !close.some((c) => c.id === s.id))
  const goOn = [...untouched.filter((s) => !s.to), ...close.filter((s) => !s.to || s.to > endDay), ...create]
  for (const s of untouched) {
    if (!s.to || s.to <= endDay) continue
    const start = (s.from ?? '') > endDay ? s.from : addDays(endDay, 1)
    const from = goOn
      .filter((n) => n.weekday === s.weekday && n.time === s.time && (n.from ?? '') <= s.to! && (!n.to || n.to >= start))
      .map((n) => n.from ?? '')
      .sort()[0]
    if (from !== undefined) close.push({ ...s, to: from > start ? addDays(from, -1) : endDay })
  }
  return { ...plan, close, create }
}

function resumePlan(data: AppData, student: Student, resumeOn: DateStr, restoreSlots: boolean): ResumePlan {
  const endDay = student.endedAt ?? addDays(resumeOn, -1)
  const resumed = { ...student, endedAt: undefined, archived: false }
  /** Inside the gap there was nothing, and a weekly day that does not go on takes its lessons with it. */
  const detached = (changed: Schedule[], created: Omit<Schedule, 'id'>[] = []) => {
    const after = data.schedules.map((s) => changed.find((c) => c.id === s.id) ?? s)
    return data.lessons.flatMap((l): Lesson[] => {
      const day = datePart(l.start)
      if (l.studentId !== student.id || !l.pausedBy || day <= endDay) return []
      const detach = [{ ...l, pausedBy: undefined }]
      if (day < resumeOn) return detach
      const planned = l.plannedStart ?? l.start
      const plannedDay = datePart(planned)
      // its time goes on: under the same weekly day, or a new one where this lesson still stands for it
      const goesOn =
        !l.scheduleId ||
        after.some((s) => s.id === l.scheduleId && (!s.to || s.to >= plannedDay)) ||
        created.some((s) => s.weekday === weekday(plannedDay) && s.time === timePart(planned) && s.from <= plannedDay && (!s.to || s.to >= plannedDay))
      if (!goesOn) return detach
      // a pause removed while studies were over could not give the lesson back: do that now
      const holder = data.breaks.find((b) => covers(b, l.studentId, day))
      if (data.breaks.some((b) => b.id === l.pausedBy) || l.status !== 'cancelled') return []
      return [holder ? { ...l, pausedBy: holder.id } : { ...l, status: 'planned', pausedBy: undefined }]
    })
  }
  const open = data.schedules
    .filter((s) => s.studentId === student.id && !s.to && s.from > endDay && s.from >= resumeOn)
    .sort((a, b) => a.from.localeCompare(b.from))
  /** A day added since at the same time takes over: the restored one stops the day before. */
  const until = (slot: Schedule) => {
    const next = open.find((s) => s.weekday === slot.weekday && s.time === slot.time)
    return next && addDays(next.from, -1)
  }
  const slots = restoreSlots ? restorableSlots(data, student, resumeOn) : []
  // back before (or right after) the end: there is no gap, so the old slots simply go on. New ones
  // would either bill the same days twice or start later than the chosen date.
  if (restoreSlots && student.endedAt && resumeOn <= addDays(student.endedAt, 1)) {
    const reopen = slots.map(({ to: _to, ...slot }) => {
      const to = until(slot)
      return to ? { ...slot, to } : slot
    })
    return { close: reopen, create: [], student: resumed, detach: detached(reopen) }
  }
  const close: Schedule[] = data.schedules
    // one that starts inside the gap must not come alive and bill it; one that starts on the return date
    // or later keeps its own start
    .filter((s) => s.studentId === student.id && (!s.to || s.to > endDay) && ((s.from ?? '') <= endDay || (!!student.endedAt && s.from < resumeOn)))
    .map((s) => ({ ...s, to: endDay }))
  // a day that had not started and starts on the return date or later: open it again as it was
  const pending = slots.filter((s) => !!s.to && s.from > endDay && s.from >= resumeOn)
  for (const { to: _to, ...slot } of pending) {
    const to = until(slot)
    close.push(to ? { ...slot, to } : slot)
  }
  const create = slots.filter((s) => !pending.includes(s)).flatMap(({ id: _id, to: _to, demo: _demo, ...rest }) => {
    const to = until({ ...rest, id: _id })
    if (to && to < resumeOn) return []
    return [{ ...rest, from: resumeOn, ...(to && { to }) }]
  })
  return { close, create, student: resumed, detach: detached(close, create) }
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
  const closed = schedule.from >= today ? null : { ...schedule, to: addDays(today, -1), removed: true }
  // saved lessons take the subject from their slot: hand it over before the slot is deleted
  if (!closed && schedule.subjectId) {
    for (const l of data.lessons) {
      if (l.scheduleId === schedule.id && l.subjectId === undefined && !remove.includes(l.id)) save.push({ ...l, subjectId: schedule.subjectId })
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
 * Saved lessons on the new pause's days that stay, because another pause already covered them when they
 * were saved. The pause sheet says so.
 */
export function lessonsKeptUnderBreak(data: AppData, pause: Omit<Break, 'id'>, previous?: Break, openedId?: string): Lesson[] {
  return data.lessons.filter((l) => {
    if (l.id === openedId || l.status !== 'planned' || (pause.studentId && l.studentId !== pause.studentId)) return false
    const day = datePart(l.start)
    if (day < pause.from || day > pause.to || (previous && day >= previous.from && day <= previous.to)) return false
    return data.breaks.some((b) => b.id !== previous?.id && covers(b, l.studentId, day))
  })
}

export type OwnDetail = 'subject' | 'duration' | 'price' | 'note'

/** What was set for this one lesson only, and is lost when the schedule makes it again. */
export function ownDetails(data: AppData, lessonId: string): OwnDetail[] {
  const l = data.lessons.find((x) => x.id === lessonId)
  if (!l) return []
  const slot = data.schedules.find((s) => s.id === l.scheduleId)
  const own: Record<OwnDetail, boolean> = {
    subject: !!l.subjectId && l.subjectId !== slot?.subjectId,
    duration: l.duration !== slot?.duration,
    price: l.price !== undefined,
    note: !!l.note,
  }
  return (Object.keys(own) as OwnDetail[]).filter((k) => own[k])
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
  // a moved lesson is never dropped: it would come back on its old day, outside the pause
  const moved = !!l.plannedStart && l.plannedStart !== l.start
  return ownDetails(data, l.id).length === 0 && !moved && stillScheduled(data, l) ? 'drop' : 'cancel'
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
 * The saved, still planned lessons a new or widened pause covers: without this they would override it
 * and be billed. Days the pause already had are left alone ("the lesson happens anyway").
 */
export function lessonsUnderBreak(
  data: AppData,
  pause: Omit<Break, 'id'>,
  previous?: Break,
  /** the lesson the pause is made from: the student is away from it, whatever was said before */
  openedId?: string,
): { drop: string[]; cancel: Lesson[] } {
  const result = { drop: [] as string[], cancel: [] as Lesson[] }
  for (const l of data.lessons) {
    const opened = l.id === openedId
    if ((l.status !== 'planned' && !(opened && l.status === 'done')) || (pause.studentId && l.studentId !== pause.studentId)) continue
    const day = datePart(l.start)
    const covered = data.breaks.some((b) => b.id !== previous?.id && covers(b, l.studentId, day))
    // saved on a day a pause already covered: it was meant to happen
    if (!opened && (covered || (previous && day >= previous.from && day <= previous.to))) continue
    let effect = breakEffect(data, l.id, pause.from, pause.to)
    // dropped under another pause it would be lost with this one removed
    if (effect === 'drop' && covered) effect = 'cancel'
    if (effect === 'drop') result.drop.push(l.id)
    else if (effect === 'cancel') result.cancel.push({ ...l, status: 'cancelled' })
  }
  return result
}

/**
 * What "the student stops studying" writes: weekly days end on `end` (one that would start later is kept,
 * closed, so it can be offered on return and its saved lessons keep their subject), and planned lessons
 * after that day are removed. One moved there from a day the schedule still covers is cancelled instead:
 * deleted, it would come back on its old day as if it had been given.
 */
export function planEnd(
  data: AppData,
  student: Student,
  end: DateStr,
  archive: boolean,
): { schedules: Schedule[]; remove: string[]; cancel: Lesson[]; student: Student } {
  const ended = { ...student, endedAt: end, archived: archive }
  const schedules = data.schedules.filter((s) => s.studentId === student.id && !(s.to && s.to <= end)).map((s) => ({ ...s, to: end }))
  const after = {
    ...data,
    students: data.students.map((s) => (s.id === student.id ? ended : s)),
    schedules: data.schedules.map((s) => schedules.find((c) => c.id === s.id) ?? s),
  }
  const gone = data.lessons.filter((l) => l.studentId === student.id && datePart(l.start) > end && l.status === 'planned')
  // Brought back by the day it was saved under, or by a newer one at the same time that the saved lesson
  // stands in for: deleted, either would show up as given.
  const standsFor = (l: Lesson) => {
    const planned = l.plannedStart
    if (!l.scheduleId || !planned) return false
    const day = datePart(planned)
    return after.schedules.some(
      (s) => s.id !== l.scheduleId && s.studentId === l.studentId && s.weekday === weekday(day) && s.time === timePart(planned) && s.from <= day && (!s.to || s.to >= day),
    )
  }
  const back = gone.filter((l) => stillScheduled(after, l) || standsFor(l))
  return {
    schedules,
    remove: gone.filter((l) => !back.includes(l)).map((l) => l.id),
    cancel: back.map((l) => ({ ...l, status: 'cancelled', pausedBy: undefined })),
    student: ended,
  }
}

/** Weekly days that clash with a new one: the student's own at the same time, or anyone else's overlapping. */
export function slotConflicts(data: AppData, slot: Omit<Schedule, 'id'>): { duplicate: boolean; others: Schedule[] } {
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
  const start = minutes(slot.time)
  const ended = new Map(data.students.map((s) => [s.id, s.endedAt]))
  const gone = new Set(data.students.filter((s) => s.archived && !s.endedAt).map((s) => s.id))
  const running = data.schedules.filter((s) => {
    if (gone.has(s.studentId)) return false
    // ending studies closes the student's own days, so one still open was added since and will go on
    const last = s.to ?? (s.studentId === slot.studentId ? undefined : ended.get(s.studentId))
    return s.weekday === slot.weekday && (!last || (last >= slot.from && last >= s.from))
  })
  return {
    duplicate: running.some((s) => s.studentId === slot.studentId && s.time === slot.time),
    // the student's own at another time counts too
    others: running.filter(
      (s) => !(s.studentId === slot.studentId && s.time === slot.time) && start < minutes(s.time) + s.duration && minutes(s.time) < start + slot.duration,
    ),
  }
}

export interface Charged {
  count: number
  amount: number
  /** what the students concerned owe after the change */
  debt: number
  /** how many students that is */
  students: number
}

/**
 * Past lessons that a change would newly count as held. Anything that brings lessons back or starts them
 * from a past date bills them at once, which the tutor has to be told before saving.
 */
export function chargedBy(data: AppData, after: AppData, now: DateTimeStr): Charged {
  const before = buildLedger(data, now).byStudent
  const result = { count: 0, amount: 0, debt: 0, students: 0 }
  for (const [studentId, { balance }] of buildLedger(after, now).byStudent) {
    const known = before.get(studentId)?.balance.allocations
    const added = [...balance.allocations].filter(([id]) => !known?.has(id))
    if (added.length === 0) continue
    result.count += added.length
    result.amount += added.reduce((sum, [, a]) => sum + a.earned, 0)
    result.debt += balance.debtAmount
    result.students += 1
  }
  return result
}

export interface MoneyChange extends Charged {
  /** how much more the lessons already held cost, as after a price dated back */
  dearer: number
}

/** Everything a change adds to what past lessons cost. The debt is that of all the students it adds to, each once. */
export function moneyChange(data: AppData, after: AppData, now: DateTimeStr): MoneyChange {
  const before = buildLedger(data, now).byStudent
  const result = { count: 0, amount: 0, dearer: 0, debt: 0, students: 0 }
  for (const [studentId, { balance }] of buildLedger(after, now).byStudent) {
    const known = before.get(studentId)?.balance.allocations
    let count = 0
    let more = 0
    for (const [id, a] of balance.allocations) {
      const held = known?.get(id)
      if (held) more += a.earned - held.earned
      else {
        count += 1
        result.amount += a.earned
      }
    }
    // less than a kopeck is only rounding of package prices
    const dearer = more < 0.01 ? 0 : more
    if (count === 0 && dearer === 0) continue
    result.count += count
    result.dearer += dearer
    result.debt += balance.debtAmount
    result.students += 1
  }
  return result
}

/** The data as it will be after a pause is made, changed or (without `next`) removed. */
export function withBreakChange(
  data: AppData,
  previous: Break | undefined,
  next: Break | undefined,
  saved: { drop: string[]; cancel: Lesson[] } = { drop: [], cancel: [] },
): AppData {
  const released = previous ? lessonsReleased(data, previous.id, next) : []
  const written = new Map([...released, ...saved.cancel.map((l) => ({ ...l, pausedBy: next?.id }))].map((l) => [l.id, l]))
  const breaks = data.breaks.filter((b) => b.id !== previous?.id && b.id !== next?.id)
  return {
    ...data,
    breaks: next ? [...breaks, next] : breaks,
    lessons: data.lessons.filter((l) => !saved.drop.includes(l.id)).map((l) => written.get(l.id) ?? l),
  }
}

/** The data with one lesson saved, or with its saved copy removed. */
export function withLesson(data: AppData, id: string, lesson?: Lesson): AppData {
  const lessons = data.lessons.filter((l) => l.id !== id)
  return { ...data, lessons: lesson ? [...lessons, lesson] : lessons }
}

/** What bringing the student back would bill at once: a return date in the past, or right after the end. */
export function chargedByResume(data: AppData, student: Student, resumeOn: DateStr, restoreSlots: boolean, now: DateTimeStr): Charged {
  const plan = planResume(data, student, resumeOn, restoreSlots)
  const closed = new Map(plan.close.map((s) => [s.id, s]))
  const detached = new Map(plan.detach.map((l) => [l.id, l]))
  return chargedBy(
    data,
    {
      ...data,
      students: data.students.map((s) => (s.id === student.id ? plan.student : s)),
      schedules: [...data.schedules.map((s) => closed.get(s.id) ?? s), ...plan.create.map((s, i) => ({ ...s, id: `resumed-${i}` }))],
      lessons: data.lessons.map((l) => detached.get(l.id) ?? l),
    },
    now,
  )
}

/** Everything kept about a student, the student last: an interrupted removal must not leave records without one. */
export function recordsOf(data: AppData, studentId: string): { collection: CollectionName; id: string }[] {
  const own = (['goals', 'notes', 'breaks', 'payments', 'lessons', 'schedules'] as const).flatMap((collection) =>
    (data[collection] as { id: string; studentId?: string }[]).filter((r) => r.studentId === studentId).map(({ id }) => ({ collection, id })),
  )
  return [...own, { collection: 'students', id: studentId }]
}
