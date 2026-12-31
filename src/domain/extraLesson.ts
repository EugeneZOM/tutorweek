import { addMinutes, combine, datePart, timePart, weekday } from './dates'
import { findOverlaps, type Occurrence } from './occurrences'
import type { DateStr, DateTimeStr, Schedule } from './types'

const DEFAULT = { time: '16:00', duration: 60 }
const STEP = 30
/** No later start is offered. */
const LATEST = '22:00'

/** When and how long the student usually has lessons: as on that weekday, else as on the nearest one after it. */
export function usualLesson(schedules: Schedule[], studentId: string, date: DateStr): { time: string; duration: number; subjectId?: string } {
  const after = (s: Schedule) => (s.weekday - weekday(date) + 7) % 7
  const [slot] = schedules
    .filter((s) => s.studentId === studentId && (!s.to || (s.to >= date && s.to >= s.from)))
    .sort((a, b) => after(a) - after(b) || a.time.localeCompare(b.time))
  return slot ? { time: slot.time, duration: slot.duration, subjectId: slot.subjectId } : DEFAULT
}

/**
 * The first free start on `date` from `time` on, and not in the past if it is today.
 * With no room left in the day, the first start still ahead, or `time` if there is none. `day` holds the lessons of that date.
 */
export function freeStart(day: Occurrence[], date: DateStr, time: string, duration: number, now: DateTimeStr): string {
  const usual = combine(date, time)
  let start = usual
  if (date === datePart(now)) while (start <= now && datePart(start) === date) start = addMinutes(start, STEP)
  const ahead = datePart(start) === date ? timePart(start) : time
  for (; datePart(start) === date && (start === usual || timePart(start) <= LATEST); start = addMinutes(start, STEP)) {
    if (findOverlaps(day, { id: '', start, end: addMinutes(start, duration) }).length === 0) return timePart(start)
  }
  return ahead
}
