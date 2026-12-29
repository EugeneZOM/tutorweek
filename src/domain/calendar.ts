import { addDays, datePart, parseDate } from './dates'
import { getOccurrences } from './occurrences'
import type { AppData, DateStr, DateTimeStr } from './types'

/** Lessons that go to an external calendar. */
export interface CalendarEvent {
  /** the lesson's occurrence id */
  id: string
  title: string
  start: DateTimeStr
  end: DateTimeStr
}

export const PAST_DAYS = 7
export const FUTURE_DAYS = 56
export const REMINDER_MINUTES = 30

/**
 * `since`: the day of the last sync. Lessons changed after it must be corrected even if
 * they are older than a week by now.
 */
export function calendarWindow(today: DateStr, since: DateStr = today) {
  return { from: addDays(since < today ? since : today, -PAST_DAYS), to: addDays(today, FUTURE_DAYS) }
}

/** Real lessons around today: no cancelled ones, none during holidays, no demo students. */
export function calendarEvents(data: AppData, now: DateTimeStr, since?: DateStr): CalendarEvent[] {
  const { from, to } = calendarWindow(datePart(now), since)
  const students = new Map(data.students.filter((s) => !s.demo).map((s) => [s.id, s]))
  const subjects = new Map(data.subjects.map((s) => [s.id, s.name]))
  return getOccurrences(data, from, to, now)
    .filter((o) => students.has(o.studentId) && o.effectiveStatus !== 'cancelled' && o.effectiveStatus !== 'paused')
    .map((o) => ({
      id: o.id,
      title: [students.get(o.studentId)!.name, o.subjectId && subjects.get(o.subjectId)].filter(Boolean).join(' · '),
      start: o.start,
      end: o.end,
    }))
}

// ---------- .ics file (Apple Calendar, Outlook and others) ----------

const utc = (dt: DateTimeStr | Date) =>
  (typeof dt === 'string' ? parseDate(dt) : dt).toISOString().replace(/[-:]|\.\d{3}/g, '')

const escape = (s: string) => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n')

/** RFC 5545: lines longer than 75 bytes continue on the next line after a space. */
function fold(line: string) {
  const bytes = new TextEncoder()
  let out = ''
  let size = 0
  for (const ch of line) {
    const n = bytes.encode(ch).length
    if (size + n > 75) {
      out += '\r\n '
      size = 1
    }
    out += ch
    size += n
  }
  return out
}

export function toIcs(events: CalendarEvent[], stamp: Date = new Date()): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TutorWeek//UK', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:TutorWeek']
  for (const e of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.id}@tutorweek`,
      `DTSTAMP:${utc(stamp)}`,
      `DTSTART:${utc(e.start)}`,
      `DTEND:${utc(e.end)}`,
      `SUMMARY:${escape(e.title)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escape(e.title)}`,
      `TRIGGER:-PT${REMINDER_MINUTES}M`,
      'END:VALARM',
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}
