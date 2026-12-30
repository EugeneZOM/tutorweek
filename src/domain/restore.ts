import { settleEnd } from './occurrences'
import { chargedBy, type Charged } from './studies'
import type { AppData, CollectionName, DateStr, DateTimeStr, Schedule } from './types'

const overlap = (a: Schedule, b: Schedule) => (!a.to || !b.from || b.from <= a.to) && (!b.to || !a.from || a.from <= b.to)

/**
 * What restoring a backup writes over the data that is there. Records go back to how they were, with two
 * exceptions, or lessons would be billed that never took place:
 * - A weekly day closed or removed since stays so if the student has got other days instead: those are not
 *   in the backup and stay, so both would run.
 * - The end of studies that an early version left out is written down as the backup implies it: payments
 *   made since would move it.
 */
export function planRestore(data: AppData, copy: AppData, today: DateStr): AppData {
  const inCopy = new Set(copy.schedules.map((s) => s.id))
  const now = new Map(data.schedules.map((s) => [s.id, s]))
  const addedSince = data.schedules.filter((s) => !inCopy.has(s.id))
  const schedules = copy.schedules.flatMap((s) => {
    const added = addedSince.filter((a) => a.studentId === s.studentId)
    if (added.length === 0) return [s]
    const current = now.get(s.id)
    if (current?.to && (!s.to || s.to > current.to)) return [{ ...s, to: current.to, ...(current.removed && { removed: true }) }]
    return !current && added.some((a) => a.weekday === s.weekday && a.time === s.time && overlap(a, s)) ? [] : [s]
  })
  const known = new Map(data.students.map((s) => [s.id, s]))
  const students = copy.students.map((s) => {
    const current = known.get(s.id)
    if (!current || !s.archived || s.endedAt) return s
    return { ...s, endedAt: current.endedAt ?? settleEnd(copy, s, today).endedAt }
  })
  return { ...copy, students, schedules }
}

/** Past lessons that a restore would newly bill to students who are in the app now. */
export function chargedByRestore(data: AppData, plan: AppData, now: DateTimeStr): Charged {
  const after = { ...data }
  for (const c of Object.keys(plan) as CollectionName[]) {
    const written = new Set((plan[c] as { id: string }[]).map((r) => r.id))
    ;(after[c] as unknown[]) = [...(data[c] as { id: string }[]).filter((r) => !written.has(r.id)), ...plan[c]]
  }
  const known = new Set(data.students.map((s) => s.id))
  return chargedBy(data, { ...after, students: after.students.filter((s) => known.has(s.id)) }, now)
}
