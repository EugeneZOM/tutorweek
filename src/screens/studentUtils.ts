import { today } from '../domain/dates'
import type { Schedule } from '../domain/types'

/** Subjects of the student's active schedules. */
export function studentSubjects(schedules: Schedule[], studentId: string): string[] {
  const d = today()
  const ids = schedules.filter((s) => s.studentId === studentId && (!s.to || s.to >= d) && s.subjectId).map((s) => s.subjectId!)
  return [...new Set(ids)]
}
