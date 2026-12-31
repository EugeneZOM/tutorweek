import { describe, expect, it } from 'vitest'
import { calendarEvents, toIcs } from './calendar'
import type { AppData } from './types'

const data: AppData = {
  subjects: [{ id: 'm', name: 'Математика', color: 'indigo' }],
  students: [
    { id: 'a', name: 'Аня', prices: [], archived: false },
    { id: 'd', name: 'Демо', prices: [], archived: false, demo: true },
  ],
  schedules: [
    { id: 's', studentId: 'a', weekday: 1, time: '16:00', duration: 60, from: '2026-01-05', subjectId: 'm' },
    { id: 'sd', studentId: 'd', weekday: 1, time: '18:00', duration: 60, from: '2026-01-05' },
  ],
  lessons: [{ id: 's_2026-01-12', studentId: 'a', scheduleId: 's', start: '2026-01-12T16:00', duration: 60, status: 'cancelled' }],
  breaks: [{ id: 'b', from: '2026-01-19', to: '2026-01-19' }],
  payments: [],
  notes: [], goals: [],
}

describe('calendar', () => {
  const events = calendarEvents(data, '2026-01-05T09:00')

  it('takes real lessons only: no cancelled, holidays or demo students', () => {
    expect(events[0]).toEqual({
      id: 's_2026-01-05',
      title: 'Аня · Математика',
      start: '2026-01-05T16:00',
      end: '2026-01-05T17:00',
      reminder: 30,
      color: 'indigo',
    })
    const days = events.filter((e) => !e.allDay).map((e) => e.start.slice(0, 10))
    expect(days).not.toContain('2026-01-12')
    expect(days).not.toContain('2026-01-19')
    expect(days).toContain('2026-01-26')
    expect(events.filter((e) => !e.allDay).every((e) => e.title.startsWith('Аня'))).toBe(true)
  })

  it('reaches back to the last sync, so late changes are corrected', () => {
    const late = calendarEvents(data, '2026-03-02T09:00')
    expect(late[0].start.slice(0, 10)).toBe('2026-02-23')
    const since = calendarEvents(data, '2026-03-02T09:00', { since: '2026-02-02' })
    expect(since[0].start.slice(0, 10)).toBe('2026-01-26')
  })

  it('adds vacations as all-day events, students’ breaks only when asked', () => {
    const withPause = { ...data, breaks: [...data.breaks, { id: 'p', studentId: 'a', from: '2026-02-02', to: '2026-02-03', reason: 'Канікули' }] }
    const allDay = (studentBreaks: boolean) => calendarEvents(withPause, '2026-01-05T09:00', { studentBreaks }).filter((e) => e.allDay)
    expect(allDay(false).map((e) => e.title)).toEqual(['🏖️ Моя відпустка'])
    expect(allDay(true).map((e) => e.title)).toEqual(['🏖️ Моя відпустка', 'Аня: канікули'])
    const ics = toIcs(allDay(true))
    expect(ics).toContain('DTSTART;VALUE=DATE:20260202')
    expect(ics).toContain('DTEND;VALUE=DATE:20260204')
    expect(ics).not.toContain('VALARM')
  })

  it('names the tutor’s break by its reason', () => {
    const title = (reason: string) =>
      calendarEvents({ ...data, breaks: [{ ...data.breaks[0], reason }] }, '2026-01-05T09:00').find((e) => e.allDay)?.title
    expect(title('Вихідні')).toBe('🌿 Мої вихідні')
    expect(title('Хвороба')).toBe('🤒 Не працюю: хвороба')
  })

  it('can leave names out and drop the reminder', () => {
    const [first] = calendarEvents(data, '2026-01-05T09:00', { hideNames: true, reminder: 0 })
    expect(first.title).toBe('Математика')
    expect(toIcs([first])).not.toContain('VALARM')
  })

  it('writes an .ics file with reminders and short lines', () => {
    const ics = toIcs([{ ...events[0], title: 'Дуже довге ім’я учня, якому не вистачає одного рядка; і ще трохи' }])
    expect(ics).toContain('UID:s_2026-01-05@tutorweek')
    expect(ics).toContain('TRIGGER:-PT30M')
    expect(ics.replace(/\r\n /g, '')).toContain('учня\\, якому')
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
  })
})
