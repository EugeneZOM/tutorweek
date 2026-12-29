import { describe, expect, it } from 'vitest'
import { backupJson, parseBackup } from '../data/backup'
import { buildDemoData } from '../data/demo'
import { emptyData } from '../data/store'
import { lessonsToDrop } from './studies'
import type { Lesson } from './types'
import { isValidRecord } from './validate'

describe('backup records', () => {
  it('accepts everything the app writes', () => {
    const data = buildDemoData('2026-12-29')
    expect(parseBackup(backupJson(data)).data).toEqual(JSON.parse(JSON.stringify(data)))
  })

  it('accepts a student from an early version', () => {
    expect(isValidRecord('students', { id: 's', name: 'A', contact: '@mum', prices: [] })).toBe(true)
  })

  it('refuses records that would break the app', () => {
    expect(isValidRecord('students', { id: 's', name: 'A' })).toBe(false)
    expect(isValidRecord('subjects', { id: 's', name: 'A', color: 'pink' })).toBe(false)
    expect(isValidRecord('payments', { id: 'p', studentId: 's', date: '2026-01-01', kind: 'money', amount: '500' })).toBe(false)
    expect(() => parseBackup(JSON.stringify({ app: 'tutorweek', data: { students: [{ id: 's', name: 'A' }] } }))).toThrow()
  })
})

describe('removing a weekly slot', () => {
  const lesson = (id: string, start: string, plannedStart: string, status: Lesson['status'] = 'planned'): Lesson => ({
    id,
    studentId: 's',
    scheduleId: 'c',
    start,
    plannedStart,
    duration: 60,
    status,
  })

  it('takes the upcoming saved lessons of the slot, and nothing else', () => {
    const data = emptyData()
    data.lessons = [
      lesson('moved', '2026-01-20T10:00', '2026-01-19T10:00'),
      lesson('cancelled', '2026-01-26T10:00', '2026-01-26T10:00', 'cancelled'),
      lesson('past', '2026-01-05T10:00', '2026-01-05T10:00'),
      lesson('rescheduled from last week', '2026-01-21T10:00', '2026-01-12T10:00'),
      lesson('already given', '2026-01-27T10:00', '2026-01-26T10:00', 'done'),
      { ...lesson('other slot', '2026-01-20T12:00', '2026-01-19T12:00'), scheduleId: 'other' },
    ]
    expect(lessonsToDrop(data, 'c', '2026-01-15T12:00').map((l) => l.id)).toEqual(['moved', 'cancelled'])
  })
})
