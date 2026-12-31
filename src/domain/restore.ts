import { datePart } from './dates'
import { settledStarts, settleEnd } from './occurrences'
import { chargedBy, repricedBy, type Charged, type Repriced } from './studies'
import type { AppData, CollectionName, DateStr, DateTimeStr, Schedule, Student } from './types'

/**
 * What restoring a backup writes over the data that is there. Records go back to how they were, with these
 * exceptions, or lessons would be billed that never took place, or held ones would vanish:
 * - A weekly day closed or removed since stays so if the student has got other days instead: those are not
 *   in the backup and stay, so both would run. So do the lessons planned under it that were removed with it.
 * - A student who has come back since stays back: their new days are not in the backup either.
 * - The start of a day and the end of studies that an early version left out are written down as the backup
 *   implies them: payments made since would move them.
 */
export function planRestore(data: AppData, copy: AppData, today: DateStr): AppData {
  const inCopy = new Set(copy.schedules.map((s) => s.id))
  const now = new Map(data.schedules.map((s) => [s.id, s]))
  const known = new Map(data.students.map((s) => [s.id, s]))
  const startsNow = settledStarts(data, today)
  const starts = new Map([...settledStarts(copy, today), ...startsNow, ...data.schedules.filter((s) => s.from)].map((s) => [s.id, s.from]))
  const addedSince = new Set(data.schedules.filter((s) => !inCopy.has(s.id)).map((s) => s.studentId))
  /** The day runs longer now than in the backup. */
  const longer = (s: Schedule) => {
    const current = now.get(s.id)
    return !!s.to && !!current && (!current.to || current.to > s.to)
  }

  const backSince = new Map<string, Student>()
  const students = copy.students.map((s) => {
    const current = known.get(s.id)
    if (!current || (!s.archived && !s.endedAt)) return s
    const end = settleEnd(copy, s, today).endedAt!
    const currentEnd = settleEnd(data, current, today).endedAt
    if ((!currentEnd || currentEnd > end) && (addedSince.has(s.id) || copy.schedules.some((d) => d.studentId === s.id && longer(d)))) {
      const { endedAt: _end, ...rest } = s
      const back = { ...rest, archived: current.archived, ...(currentEnd && { endedAt: currentEnd }) }
      backSince.set(s.id, back)
      return back
    }
    return s.endedAt ? s : { ...s, endedAt: current.endedAt ?? end }
  })

  /** when a day stopped, for those that do not go on as in the backup; '' for one removed altogether */
  const stopped = new Map<string, DateStr>()
  const schedules = copy.schedules.flatMap((saved) => {
    const s = saved.from ? saved : { ...saved, from: starts.get(saved.id)! }
    const current = now.get(s.id)
    if (backSince.has(s.studentId) && longer(s)) {
      const { to: _to, ...open } = s
      return [current!.to ? { ...s, to: current!.to } : open]
    }
    if (!addedSince.has(s.studentId)) return [s]
    if (!current) {
      stopped.set(s.id, '')
      return []
    }
    if (current.to && (!s.to || s.to > current.to)) {
      stopped.set(s.id, current.to)
      return [{ ...s, to: current.to, ...(current.removed && { removed: true }) }]
    }
    return [s]
  })

  const lessonsNow = new Set(data.lessons.map((l) => l.id))
  const subjects = new Map(copy.schedules.map((s) => [s.id, s.subjectId]))
  const lessons = copy.lessons.flatMap((l) => {
    const last = l.scheduleId === undefined ? undefined : stopped.get(l.scheduleId)
    if (last === undefined) return [l]
    if (l.status === 'planned' && !lessonsNow.has(l.id) && datePart(l.plannedStart ?? l.start) > last) return []
    // a removed day can't lend its subject any more
    const subjectId = l.subjectId ?? (last === '' ? subjects.get(l.scheduleId!) : undefined)
    return [subjectId ? { ...l, subjectId } : l]
  })
  return { ...copy, students, lessons, schedules: [...schedules, ...startsNow.filter((s) => !inCopy.has(s.id))] }
}

function restored(data: AppData, plan: AppData): AppData {
  const after = { ...data }
  for (const c of Object.keys(plan) as CollectionName[]) {
    const written = new Set((plan[c] as { id: string }[]).map((r) => r.id))
    ;(after[c] as unknown[]) = [...(data[c] as { id: string }[]).filter((r) => !written.has(r.id)), ...plan[c]]
  }
  const known = new Set(data.students.map((s) => s.id))
  return { ...after, students: after.students.filter((s) => known.has(s.id)) }
}

/** Past lessons that a restore would newly bill to students who are in the app now. */
export function chargedByRestore(data: AppData, plan: AppData, now: DateTimeStr): Charged {
  return chargedBy(data, restored(data, plan), now)
}

/** How a restore would change the price of lessons held both before and after it: with the price list or a package. */
export function repricedByRestore(data: AppData, plan: AppData, now: DateTimeStr): { dearer: Repriced; cheaper: number } {
  const after = restored(data, plan)
  return { dearer: repricedBy(data, after, now), cheaper: repricedBy(after, data, now).amount }
}

/** Lessons counted as held now that a restore would stop counting. */
export function unchargedByRestore(data: AppData, plan: AppData, now: DateTimeStr): Pick<Charged, 'count' | 'amount'> {
  const { count, amount } = chargedBy(restored(data, plan), data, now)
  return { count, amount }
}
