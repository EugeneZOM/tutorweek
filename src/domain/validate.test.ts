import { describe, expect, it } from 'vitest'
import { backupJson, parseBackup } from '../data/backup'
import { buildDemoData } from '../data/demo'
import { emptyData } from '../data/store'
import { getOccurrences } from './occurrences'
import { lessonToKeep, lessonsToDrop, planSlotRemoval, stillScheduled } from './studies'
import type { Lesson } from './types'
import { findBroken, isValidRecord } from './validate'

describe('backup records', () => {
  it('accepts everything the app writes', () => {
    const data = buildDemoData('2026-12-29')
    expect(parseBackup(backupJson(data)).data).toEqual(JSON.parse(JSON.stringify(data)))
  })

  it('accepts a student from an early version', () => {
    expect(isValidRecord('students', { id: 's', name: 'A', contact: '@mum', prices: [] })).toBe(true)
  })

  it('accepts what forms could save before they required it', () => {
    expect(isValidRecord('students', { id: 's', name: 'A', prices: [{ from: '', amount: null }] })).toBe(true)
    expect(isValidRecord('schedules', { id: 'c', studentId: 's', weekday: 1, time: '10:00', duration: 60 })).toBe(true)
  })

  it('refuses records that would break the app', () => {
    expect(isValidRecord('students', { id: 's', name: 'A' })).toBe(false)
    expect(isValidRecord('subjects', { id: 's', name: 'A', color: 'pink' })).toBe(false)
    expect(isValidRecord('payments', { id: 'p', studentId: 's', date: '2026-01-01', kind: 'money', amount: '500' })).toBe(false)
    expect(() => parseBackup(JSON.stringify({ app: 'tutorweek', data: { students: [{ id: 's', name: 'A' }] } }))).toThrow()
  })

  it('restores the good records and names the broken ones', () => {
    const data = emptyData()
    data.students = [{ id: 'a', name: 'Good', prices: [], archived: false }]
    ;(data.students as unknown[]).push({ id: 'x', name: 'Bad' })
    const parsed = parseBackup(backupJson(data))
    expect(parsed.data.students.map((s) => s.id)).toEqual(['a'])
    expect(parsed.skipped).toEqual([{ collection: 'students', id: 'x', label: 'Bad (students)' }])
    expect(findBroken(data)).toEqual(parsed.skipped)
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
      { ...lesson('paid miss', '2026-02-02T10:00', '2026-02-02T10:00', 'missed'), chargeMissed: true },
      { ...lesson('other slot', '2026-01-20T12:00', '2026-01-19T12:00'), scheduleId: 'other' },
    ]
    expect(lessonsToDrop(data, 'c', '2026-01-15T12:00').map((l) => l.id)).toEqual(['moved', 'cancelled'])
  })
})

describe('removing a slot on its lesson day', () => {
  const data = emptyData()
  data.students = [{ id: 's', name: 'A', prices: [], archived: false }]
  // 2026-01-05 is a Monday
  const slot = { id: 'c', studentId: 's', weekday: 1, time: '10:00', duration: 60, from: '2026-01-05', subjectId: 'math' }
  data.schedules = [slot]

  it('keeps a lesson that has already started', () => {
    expect(lessonToKeep(data, slot, '2026-01-12T10:30')).toMatchObject({ id: 'c_2026-01-12', start: '2026-01-12T10:00', subjectId: 'math' })
  })

  it('keeps nothing before the lesson, on other days, during a break or when it is saved already', () => {
    expect(lessonToKeep(data, slot, '2026-01-12T09:00')).toBeUndefined()
    expect(lessonToKeep(data, slot, '2026-01-13T12:00')).toBeUndefined()
    const paused = { ...data, breaks: [{ id: 'b', from: '2026-01-12', to: '2026-01-12' }] }
    expect(lessonToKeep(paused, slot, '2026-01-12T12:00')).toBeUndefined()
    const saved = { ...data, lessons: [{ id: 'c_2026-01-12', studentId: 's', start: '2026-01-12T10:00', duration: 60, status: 'cancelled' as const }] }
    expect(lessonToKeep(saved, slot, '2026-01-12T12:00')).toBeUndefined()
  })
})

describe('what a removal writes', () => {
  const slot = { id: 'c', studentId: 's', weekday: 1, time: '10:00', duration: 60, from: '2026-01-12', subjectId: 'math' }
  const data = emptyData()
  data.students = [{ id: 's', name: 'A', prices: [], archived: false }]
  data.schedules = [slot]
  data.lessons = [{ id: 'c_2026-01-12', studentId: 's', scheduleId: 'c', start: '2026-01-12T10:00', duration: 60, status: 'cancelled' }]

  it('hands the subject to saved lessons when the slot is deleted', () => {
    const plan = planSlotRemoval(data, slot, '2026-01-12T12:00')
    expect(plan.schedule).toBeNull()
    expect(plan.save).toMatchObject([{ id: 'c_2026-01-12', subjectId: 'math' }])
  })

  it('closes an older slot as of yesterday', () => {
    expect(planSlotRemoval(data, { ...slot, from: '2026-01-05' }, '2026-01-12T12:00').schedule?.to).toBe('2026-01-11')
  })

  it('knows whether the slot would produce a lesson again', () => {
    expect(stillScheduled(data, data.lessons[0])).toBe(true)
    expect(stillScheduled({ ...data, schedules: [{ ...slot, to: '2026-01-11' }] }, data.lessons[0])).toBe(false)
  })
})

describe('a lesson saved with an unusable price', () => {
  it('counts at the student price and is not called broken', () => {
    const data = emptyData()
    data.students = [{ id: 's', name: 'A', prices: [{ from: '2000-01-01', amount: 100 }], archived: false }]
    data.lessons = [{ id: 'l', studentId: 's', start: '2026-01-05T10:00', duration: 60, status: 'done', price: NaN }]
    expect(findBroken(data)).toEqual([])
    expect(getOccurrences(data, '2026-01-05', '2026-01-05', '2026-01-06T00:00')[0].price).toBe(100)
  })
})
