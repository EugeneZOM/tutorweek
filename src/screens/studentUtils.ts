import { today } from '../domain/dates'
import type { Schedule } from '../domain/types'

/** Still running or yet to start; a day closed before it started is neither. */
export function isCurrentSlot(s: Schedule, day: string): boolean {
  return !s.to || (s.to >= day && s.to >= (s.from ?? ''))
}

/** Subjects of the student's active schedules. */
export function studentSubjects(schedules: Schedule[], studentId: string): string[] {
  const d = today()
  const ids = schedules.filter((s) => s.studentId === studentId && isCurrentSlot(s, d) && s.subjectId).map((s) => s.subjectId!)
  return [...new Set(ids)]
}
