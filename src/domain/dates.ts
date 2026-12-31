import { tidy } from '../i18n/tidy'
import { t } from '../i18n'
import type { DateStr, DateTimeStr } from './types'

const pad = (n: number) => String(n).padStart(2, '0')

export function toDateStr(d: Date): DateStr {
  return `${String(d.getFullYear()).padStart(4, '0')}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function toDateTimeStr(d: Date): DateTimeStr {
  return `${toDateStr(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function parseDate(s: DateStr | DateTimeStr): Date {
  const [datePart, timePart = '00:00'] = s.split('T')
  const [y, m, d] = datePart.split('-').map(Number)
  const [hh, mm] = timePart.split(':').map(Number)
  return new Date(y, m - 1, d, hh, mm)
}

export function today(): DateStr {
  return toDateStr(new Date())
}

export function nowStr(): DateTimeStr {
  return toDateTimeStr(new Date())
}

export function addDays(date: DateStr, days: number): DateStr {
  const d = parseDate(date)
  d.setDate(d.getDate() + days)
  return toDateStr(d)
}

export function addMinutes(dt: DateTimeStr, minutes: number): DateTimeStr {
  const d = parseDate(dt)
  d.setMinutes(d.getMinutes() + minutes)
  return toDateTimeStr(d)
}

/** 1 = Monday … 7 = Sunday */
export function weekday(date: DateStr): number {
  const js = parseDate(date).getDay()
  return js === 0 ? 7 : js
}

export function datePart(dt: DateTimeStr): DateStr {
  return dt.slice(0, 10)
}

export function timePart(dt: DateTimeStr): string {
  return dt.slice(11, 16)
}

export function combine(date: DateStr, time: string): DateTimeStr {
  return `${date}T${time}`
}

export function startOfWeek(date: DateStr): DateStr {
  return addDays(date, 1 - weekday(date))
}

export function startOfMonth(date: DateStr): DateStr {
  return `${date.slice(0, 7)}-01`
}

export function endOfMonth(date: DateStr): DateStr {
  const d = parseDate(startOfMonth(date))
  d.setMonth(d.getMonth() + 1)
  d.setDate(0)
  return toDateStr(d)
}

export function addMonths(date: DateStr, months: number): DateStr {
  const d = parseDate(startOfMonth(date))
  d.setMonth(d.getMonth() + months)
  return toDateStr(d)
}

export type Period = 'week' | 'month' | 'year'

export function periodRange(period: Period, anchor: DateStr): { from: DateStr; to: DateStr } {
  switch (period) {
    case 'week': {
      const from = startOfWeek(anchor)
      return { from, to: addDays(from, 6) }
    }
    case 'month':
      return { from: startOfMonth(anchor), to: endOfMonth(anchor) }
    case 'year': {
      const y = anchor.slice(0, 4)
      return { from: `${y}-01-01`, to: `${y}-12-31` }
    }
  }
}

export function shiftPeriod(period: Period, anchor: DateStr, step: number): DateStr {
  switch (period) {
    case 'week':
      return addDays(anchor, 7 * step)
    case 'month':
      return addMonths(anchor, step)
    case 'year':
      return `${Number(anchor.slice(0, 4)) + step}-01-01`
  }
}

export const weekdayShort = (wd: number) => t.dates.weekdaysShort[wd - 1]
export const weekdayInline = (wd: number) => t.dates.weekdaysInline[wd - 1]
export const weekdayLong = (wd: number) => t.dates.weekdaysLong[wd - 1]

export function formatDayLong(date: DateStr): string {
  const d = parseDate(date)
  return tidy(`${weekdayLong(weekday(date))}, ${d.getDate()} ${t.dates.months[d.getMonth()]}`)
}

export function formatDayShort(date: DateStr): string {
  const d = parseDate(date)
  return tidy(`${d.getDate()} ${t.dates.months[d.getMonth()]}`)
}

export function formatPeriod(period: Period, anchor: DateStr): string {
  const { from, to } = periodRange(period, anchor)
  if (period === 'year') return from.slice(0, 4)
  if (period === 'month') return `${t.dates.monthsAlone[parseDate(from).getMonth()]} ${from.slice(0, 4)}`
  return tidy(`${formatDayShort(from)} – ${formatDayShort(to)}`)
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (!h) return t.dates.minutes(m)
  if (m === 30) return t.dates.hoursHalf(h)
  return m ? t.dates.hoursMinutes(h, m) : t.dates.hours(h)
}

/** A date in a long history: with the year when it is not the current one. */
export function formatDayDated(date: DateStr): string {
  const year = date.slice(0, 4)
  return tidy(`${formatDayMedium(date)}${year === today().slice(0, 4) ? '' : ` ${year}`}`)
}

/** Nothing starts before this: an earlier year is a typing slip that would bill thousands of weeks. */
export const EARLIEST_START = '2000-01-01'

export function formatDayShortDated(date: DateStr): string {
  const year = date.slice(0, 4)
  return tidy(`${formatDayShort(date)}${year === today().slice(0, 4) ? '' : ` ${year}`}`)
}

/** "пн, 16 листопада" */
export function formatDayMedium(date: DateStr): string {
  return `${weekdayInline(weekday(date))}, ${formatDayShort(date)}`
}

export const weekdayEvery = (wd: number) => t.dates.weekdaysEvery[wd - 1]

/** "за листопад", "за тиждень", "за 2026 рік" */
export function periodPhrase(period: Period, anchor: DateStr): string {
  if (period === 'week') return t.dates.forWeek
  if (period === 'year') return t.dates.forYear(anchor.slice(0, 4))
  return t.dates.forMonth(parseDate(anchor).getMonth())
}

/** Relative day name if close to today: "сьогодні", "завтра", "вчора". */
export function relativeDay(date: DateStr, todayDate: DateStr): string | null {
  if (date === todayDate) return t.common.today
  if (date === addDays(todayDate, 1)) return t.common.tomorrow
  if (date === addDays(todayDate, -1)) return t.common.yesterday
  return null
}

export function monthYear(date: DateStr): string {
  return `${t.dates.monthsAlone[parseDate(date).getMonth()]} ${date.slice(0, 4)}`
}

/** "28 жовтня – 3 листопада" (or a single day). */
export function formatRange(from: DateStr, to: DateStr): string {
  if (from === to) return formatDayShortDated(from)
  return tidy(`${formatDayShortDated(from)} – ${formatDayShortDated(to)}`)
}
