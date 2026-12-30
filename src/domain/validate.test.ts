import { describe, expect, it } from 'vitest'
import { backupJson, parseBackup } from '../data/backup'
import { buildDemoData } from '../data/demo'
import { emptyData } from '../data/store'
import { getOccurrences } from './occurrences'
import { breakEffect, defaultSlotStart, hasLessonOn, lessonToKeep, planResume, lessonsUnderBreak, lessonsToDrop, planSlotRemoval, stillScheduled } from './studies'
import type { Lesson, Schedule } from './types'
import { findBroken, isValidRecord, listLabels, planRepair } from './validate'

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
    expect(parsed.skipped).toEqual([{ collection: 'students', id: 'x', label: 'Bad' }])
    expect(findBroken(data)).toEqual(parsed.skipped)
    expect(listLabels(parsed.skipped)).toBe('Bad (учень)')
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

describe('records from earlier versions', () => {
  const student = { id: 's', name: 'A', archived: false, prices: [{ from: '2000-01-01', amount: 100 }, { from: '2026-01-01', amount: NaN }] }

  it('passes over an unusable price in the history', () => {
    const data = emptyData()
    data.students = [student]
    data.lessons = [{ id: 'l', studentId: 's', start: '2026-01-05T10:00', duration: 60, status: 'done' }]
    expect(findBroken(data)).toEqual([])
    expect(getOccurrences(data, '2026-01-05', '2026-01-05', '2026-01-06T00:00')[0].price).toBe(100)
  })

  it('knows that a slot without a start date still produces its lessons', () => {
    const data = emptyData()
    data.schedules = [{ id: 'c', studentId: 's', weekday: 1, time: '10:00', duration: 60 } as Schedule]
    expect(stillScheduled(data, { studentId: 's', scheduleId: 'c', start: '2026-01-05T10:00' })).toBe(true)
  })

  it('removes the upcoming saved lessons of a removed slot', () => {
    const data = emptyData()
    const slot = { id: 'c', studentId: 's', weekday: 1, time: '10:00', duration: 60, from: '2026-01-05' }
    data.schedules = [slot]
    data.lessons = [{ id: 'c_2026-01-19', studentId: 's', scheduleId: 'c', start: '2026-01-19T10:00', duration: 60, status: 'planned' }]
    expect(planSlotRemoval(data, slot, '2026-01-12T12:00').remove).toEqual(['c_2026-01-19'])
  })
})

describe('restoring with a broken student', () => {
  const data = emptyData()
  ;(data.students as unknown[]).push({ id: 'x', name: 'Bad' }, { id: 'a', name: 'Good', prices: [] })
  data.payments = [
    { id: 'p', studentId: 'x', date: '2026-01-01', kind: 'money', amount: 100 },
    { id: 'q', studentId: 'a', date: '2026-01-01', kind: 'money', amount: 100 },
  ]

  it('leaves out their records too, unless the app already has them', () => {
    const fresh = parseBackup(backupJson(data))
    expect(fresh.data.payments.map((p) => p.id)).toEqual(['q'])
    expect(fresh.orphaned).toBe(1)
    expect(parseBackup(backupJson(data), new Set(['x'])).data.payments).toHaveLength(2)
  })

  it('leaves out records of a student who is in neither place', () => {
    const lost = { ...data, payments: [...data.payments, { id: 'z', studentId: 'nobody', date: '2026-01-01', kind: 'money' as const, amount: 1 }] }
    expect(parseBackup(backupJson(lost)).orphaned).toBe(2)
  })

  it('refuses a file with nothing left to restore', () => {
    const only = { ...data, students: data.students.slice(0, 1), payments: data.payments.slice(0, 1) }
    expect(() => parseBackup(backupJson(only))).toThrow()
  })

  it('refuses text fields that are not text', () => {
    expect(isValidRecord('students', { id: 's', name: 'A', prices: [], phone: 380501 })).toBe(false)
    expect(isValidRecord('lessons', { id: 'l', studentId: 's', start: '2026-01-01T10:00', duration: 60, status: 'done', note: 5 })).toBe(false)
  })
})

describe('studies, breaks and repairs', () => {
  const student = { id: 's', name: 'A', archived: false, prices: [{ from: '2000-01-01', amount: 100 }] }
  // 2026-01-05 is a Monday
  const slot = { id: 'c', studentId: 's', weekday: 1, time: '10:00', duration: 60, from: '2026-01-05' }

  it('does not bill a day twice after ending and resuming', () => {
    const data = emptyData()
    data.students = [{ ...student, endedAt: '2026-01-19' }]
    data.schedules = [{ ...slot, to: '2026-01-19' }]
    const plan = planResume(data, data.students[0], '2026-01-12', true)
    const after = { ...data, students: [plan.student], schedules: [...plan.close, ...plan.create.map((s) => ({ ...s, id: 'n' }))] }
    const days = getOccurrences(after, '2026-01-05', '2026-01-26', '2026-02-01T00:00').map((o) => o.start.slice(0, 10))
    expect(days).toEqual(['2026-01-05', '2026-01-12', '2026-01-19', '2026-01-26'])
  })

  it('starts a new slot tomorrow once today has had its lesson', () => {
    const data = { ...emptyData(), students: [student], schedules: [slot] }
    const today = getOccurrences(data, '2026-01-12', '2026-01-12', '2026-01-12T12:00')
    expect(defaultSlotStart(today, '2026-01-12T09:00')).toBe('2026-01-12')
    expect(defaultSlotStart(today, '2026-01-12T12:00')).toBe('2026-01-13')
    expect(hasLessonOn(today, '2026-01-12')).toBe(true)
  })

  it('keeps price and note when the student is away', () => {
    const lesson = { id: 'c_2026-01-12', studentId: 's', scheduleId: 'c', start: '2026-01-12T10:00', duration: 60, status: 'planned' as const }
    const data = { ...emptyData(), students: [student], schedules: [slot], lessons: [lesson] }
    expect(breakEffect(data, lesson.id, '2026-01-12', '2026-01-18')).toBe('drop')
    expect(breakEffect(data, lesson.id, '2026-01-13', '2026-01-18')).toBe('none')
    expect(breakEffect({ ...data, lessons: [{ ...lesson, note: 'n' }] }, lesson.id, '2026-01-12', '2026-01-18')).toBe('cancel')
    expect(breakEffect({ ...data, schedules: [] }, lesson.id, '2026-01-12', '2026-01-18')).toBe('cancel')
  })

  it('repairs a broken student and never deletes one', () => {
    const data = emptyData()
    ;(data.students as unknown[]).push({ id: 'x', name: 'Bad', phone: 5 })
    ;(data.notes as unknown[]).push({ id: 'n' })
    const plan = planRepair(data)
    expect(plan.repair).toEqual([{ id: 'x', name: 'Bad', prices: [], archived: false }])
    expect(isValidRecord('students', plan.repair[0])).toBe(true)
    expect(plan.remove.map((r) => r.id)).toEqual(['n'])
  })
})

describe('pauses over saved lessons, and an early return', () => {
  const student = { id: 's', name: 'A', archived: false, prices: [{ from: '2000-01-01', amount: 100 }] }
  const slot = { id: 'c', studentId: 's', weekday: 1, time: '10:00', duration: 60, from: '2026-01-05' }
  const lesson = { id: 'c_2026-01-12', studentId: 's', scheduleId: 'c', plannedStart: '2026-01-12T10:00', start: '2026-01-13T10:00', duration: 60, status: 'planned' as const }
  const data = { ...emptyData(), students: [student], schedules: [slot], lessons: [lesson] }

  it('cancels a moved lesson inside the pause', () => {
    const pause = { studentId: 's', from: '2026-01-13', to: '2026-01-18' }
    expect(lessonsUnderBreak(data, pause).cancel.map((l) => l.status)).toEqual(['cancelled'])
    expect(lessonsUnderBreak(data, { ...pause, studentId: 'other' }).cancel).toEqual([])
    // already inside the pause before it was edited: kept on purpose
    expect(lessonsUnderBreak(data, pause, { ...pause, id: 'b' }).cancel).toEqual([])
  })

  it('continues the old slots when the student is back before the end', () => {
    const ended = { ...student, endedAt: '2026-01-19' }
    const plan = planResume({ ...data, students: [ended], schedules: [{ ...slot, to: '2026-01-19' }] }, ended, '2026-01-12', true)
    expect(plan.create).toEqual([])
    expect(plan.close).toEqual([slot])
  })
})
