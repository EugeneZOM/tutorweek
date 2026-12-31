import { describe, expect, it } from 'vitest'
import { freeStart, usualLesson } from './extraLesson'
import type { Occurrence } from './occurrences'
import type { Schedule } from './types'

// 2026-12-28 is a Monday
const slot = (weekday: number, time: string, extra: Partial<Schedule> = {}): Schedule => ({ id: `${weekday}${time}`, studentId: 's', weekday, time, duration: 45, from: '2026-01-01', ...extra })
const lesson = (from: string, to: string, effectiveStatus = 'planned') => ({ id: from, start: `2026-12-28T${from}`, end: `2026-12-28T${to}`, effectiveStatus }) as Occurrence

describe('the usual lesson of a student', () => {
  const schedules = [slot(3, '17:30', { duration: 90, subjectId: 'math' }), slot(1, '15:00'), slot(5, '10:00', { to: '2026-06-01' }), slot(2, '09:00', { studentId: 'x' })]
  it('is that of the weekday', () => {
    expect(usualLesson(schedules, 's', '2026-12-28')).toMatchObject({ time: '15:00', duration: 45 })
  })
  it('is else that of the nearest weekday after it, finished ones aside', () => {
    expect(usualLesson(schedules, 's', '2026-12-29')).toEqual({ time: '17:30', duration: 90, subjectId: 'math' })
    expect(usualLesson(schedules, 's', '2026-12-31')).toMatchObject({ time: '15:00' })
  })
  it('has a default for a student without a schedule', () => {
    expect(usualLesson(schedules, 'new', '2026-12-28')).toEqual({ time: '16:00', duration: 60 })
  })
})

describe('the free start offered', () => {
  const date = '2026-12-28'
  const before = '2026-12-27T12:00'
  it('is the usual time when it is free', () => {
    expect(freeStart([lesson('15:00', '16:00')], date, '16:00', 60, before)).toBe('16:00')
  })
  it('steps over other lessons, but not over cancelled ones', () => {
    expect(freeStart([lesson('16:00', '17:00'), lesson('17:15', '18:00')], date, '16:00', 60, before)).toBe('18:00')
    expect(freeStart([lesson('16:00', '17:00', 'cancelled')], date, '16:00', 60, before)).toBe('16:00')
  })
  it('is still ahead today, and any time of a past day', () => {
    expect(freeStart([], date, '16:00', 60, `${date}T18:20`)).toBe('18:30')
    expect(freeStart([], date, '16:00', 60, '2026-12-30T18:20')).toBe('16:00')
  })
  it('is never a past one while the day lasts, even with no room left', () => {
    expect(freeStart([lesson('20:30', '23:30')], date, '16:00', 60, `${date}T20:13`)).toBe('20:30')
    expect(freeStart([], date, '16:00', 60, `${date}T22:40`)).toBe('23:00')
    expect(freeStart([], date, '16:00', 60, `${date}T23:40`)).toBe('16:00')
    expect(freeStart([lesson('16:00', '23:59')], date, '16:00', 60, before)).toBe('16:00')
  })
})
