import { getLang, messages, t, translated, type Lang } from '../i18n'
import { breakEmoji } from './breakEmoji'
import { addDays, datePart, parseDate } from './dates'
import { getOccurrences } from './occurrences'
import type { AppData, DateStr, DateTimeStr, SubjectColor } from './types'

/** A lesson or a break as it goes to an external calendar. */
export interface CalendarEvent {
  /** the lesson's occurrence id, or `break-…` */
  id: string
  title: string
  /** a date-time for a lesson, a date for an all-day event */
  start: DateTimeStr | DateStr
  /** all-day events: the last day, inclusive */
  end: DateTimeStr | DateStr
  allDay?: boolean
  /** doesn't make the day busy (a student's break) */
  free?: boolean
  /** minutes before the start; 0 or missing = no reminder */
  reminder?: number
  /** the subject's color */
  color?: SubjectColor
}

export const PAST_DAYS = 7
export const FUTURE_DAYS = 56
export const REMINDER_CHOICES = [0, 15, 30, 60]
export const DEFAULT_REMINDER = 30

/**
 * `since`: the day of the last sync. Lessons changed after it must be corrected even if
 * they are older than a week by now.
 */
export function calendarWindow(today: DateStr, since: DateStr = today) {
  return { from: addDays(since < today ? since : today, -PAST_DAYS), to: addDays(today, FUTURE_DAYS) }
}

export interface CalendarOptions {
  /** the day of the last sync, see `calendarWindow` */
  since?: DateStr
  /** add the students' holidays and pauses too */
  studentBreaks?: boolean
  /** minutes before a lesson, 0 = none */
  reminder?: number
  /** leave the students' names out, e.g. to share the calendar */
  hideNames?: boolean
  /** the language of the titles; the one on screen if not given */
  lang?: Lang
}

/**
 * Real lessons around today (no cancelled ones, none during breaks, no demo students),
 * plus the tutor's vacations and, if asked, the students' breaks.
 */
export function calendarEvents(
  data: AppData,
  now: DateTimeStr,
  { since, studentBreaks, reminder = DEFAULT_REMINDER, hideNames, lang }: CalendarOptions = {},
): CalendarEvent[] {
  const words = lang ? messages(lang) : t
  const { from, to } = calendarWindow(datePart(now), since)
  const students = new Map(data.students.filter((s) => !s.demo).map((s) => [s.id, s]))
  const subjects = new Map(data.subjects.map((s) => [s.id, s]))
  const lessons: CalendarEvent[] = getOccurrences(data, from, to, now)
    .filter((o) => students.has(o.studentId) && o.effectiveStatus !== 'cancelled' && o.effectiveStatus !== 'paused')
    .map((o) => {
      const subject = o.subjectId ? subjects.get(o.subjectId) : undefined
      const name = hideNames ? undefined : students.get(o.studentId)!.name
      return {
        id: o.id,
        title: [name, subject?.name].filter(Boolean).join(' · ') || words.common.lesson,
        start: o.start,
        end: o.end,
        reminder,
        color: subject?.color,
      }
    })
  const breaks = data.breaks
    .filter((b) => !b.demo && b.from <= to && b.to >= from)
    .filter((b) => !b.studentId || (studentBreaks && students.has(b.studentId)))
    .map((b): CalendarEvent => {
      const reason = b.reason?.toLowerCase()
      const shown = b.reason ? translated(words.reasons, b.reason).toLowerCase() : undefined
      const title = b.studentId
        ? `${hideNames ? words.common.student : students.get(b.studentId)!.name}: ${shown ?? words.breaks.pauseLower}`
        : !shown || reason === 'відпустка'
          ? words.calendar.myVacation
          : reason === 'вихідні'
            ? words.calendar.myWeekend
            : words.calendar.notWorking(breakEmoji(reason), shown)
      return { id: `break-${b.id}`, title, start: b.from, end: b.to, allDay: true, free: !!b.studentId }
    })
  return [...lessons, ...breaks]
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
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//TutorWeek//${getLang().toUpperCase()}`, 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:TutorWeek']
  const day = (d: DateStr) => d.replaceAll('-', '')
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.id}@tutorweek`, `DTSTAMP:${utc(stamp)}`, `SUMMARY:${escape(e.title)}`)
    if (e.allDay) {
      // the end date of an all-day event is exclusive
      lines.push(`DTSTART;VALUE=DATE:${day(e.start)}`, `DTEND;VALUE=DATE:${day(addDays(e.end, 1))}`)
      if (e.free) lines.push('TRANSP:TRANSPARENT')
    } else {
      lines.push(`DTSTART:${utc(e.start)}`, `DTEND:${utc(e.end)}`)
      if (e.reminder) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escape(e.title)}`, `TRIGGER:-PT${e.reminder}M`, 'END:VALARM')
    }
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}
