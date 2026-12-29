import { describe, expect, it } from 'vitest'
import { allocate, refundable } from './billing'
import { buildLedger, financeSummary } from './ledger'
import { getOccurrences, priceToSave, scheduleLessonId, settleEnd } from './occurrences'
import { emptyData } from '../data/store'
import { lessonsReleased, lessonsToDetach, lessonsUnderBreak, planResume, previousSlots } from './studies'
import type { AppData, Lesson, Payment } from './types'

const student = { id: 's1', name: 'Петрик', prices: [{ from: '2026-01-01', amount: 500 }], archived: false }
// Mondays 16:00, 60 min, from Mon 2 Nov 2026
const schedule = { id: 'sch1', studentId: 's1', weekday: 1, time: '16:00', duration: 60, from: '2026-11-02' }

function data(partial: Partial<AppData> = {}): AppData {
  return { subjects: [], students: [student], schedules: [schedule], lessons: [], payments: [], breaks: [], notes: [], ...partial }
}

const money = (id: string, date: string, amount: number): Payment => ({ id, studentId: 's1', date, kind: 'money', amount })
const pkg = (id: string, date: string, amount: number, lessonsCount: number): Payment => ({
  id, studentId: 's1', date, kind: 'package', amount, lessonsCount,
})

describe('occurrences', () => {
  it('generates weekly lessons from a schedule', () => {
    const occ = getOccurrences(data(), '2026-11-01', '2026-11-30', '2026-11-01T00:00')
    expect(occ.map((o) => o.start)).toEqual([
      '2026-11-02T16:00', '2026-11-09T16:00', '2026-11-16T16:00', '2026-11-23T16:00', '2026-11-30T16:00',
    ])
  })

  it('treats past planned lessons as done', () => {
    const occ = getOccurrences(data(), '2026-11-01', '2026-11-30', '2026-11-10T12:00')
    expect(occ.map((o) => o.effectiveStatus)).toEqual(['done', 'done', 'planned', 'planned', 'planned'])
  })

  it('moving a lesson within the day keeps one lesson and marks it moved', () => {
    const id = scheduleLessonId('sch1', '2026-11-09')
    const lessons = [{
      id, studentId: 's1', scheduleId: 'sch1', plannedStart: '2026-11-09T16:00',
      start: '2026-11-09T14:30', duration: 60, status: 'planned' as const,
    }]
    const occ = getOccurrences(data({ lessons }), '2026-11-09', '2026-11-09', '2026-11-01T00:00')
    expect(occ).toHaveLength(1)
    expect(occ[0].start).toBe('2026-11-09T14:30')
    expect(occ[0].moved).toBe(true)
  })

  it('moving a lesson to another day removes it from the original day', () => {
    const id = scheduleLessonId('sch1', '2026-11-09')
    const lessons = [{
      id, studentId: 's1', scheduleId: 'sch1', plannedStart: '2026-11-09T16:00',
      start: '2026-11-11T10:00', duration: 60, status: 'planned' as const,
    }]
    const occ = getOccurrences(data({ lessons }), '2026-11-09', '2026-11-11', '2026-11-01T00:00')
    expect(occ.map((o) => o.start)).toEqual(['2026-11-11T10:00'])
  })

  it('uses the price valid on the lesson date', () => {
    const s = { ...student, prices: [{ from: '2026-01-01', amount: 500 }, { from: '2026-11-15', amount: 600 }] }
    const occ = getOccurrences(data({ students: [s] }), '2026-11-01', '2026-11-20', '2026-11-01T00:00')
    expect(occ.map((o) => o.price)).toEqual([500, 500, 600])
  })
})

describe('billing', () => {
  const lessons = (n: number, now = '2026-12-31T00:00') =>
    getOccurrences(data(), '2026-11-01', '2026-12-31', now).slice(0, n)

  it('per-lesson payments: debt when unpaid', () => {
    const r = allocate([money('p1', '2026-11-02', 500)], lessons(3))
    expect(r.debtCount).toBe(2)
    expect(r.debtAmount).toBe(1000)
    expect(r.moneyLeft).toBe(0)
  })

  it('partial payment leaves partial debt', () => {
    const r = allocate([money('p1', '2026-11-02', 700)], lessons(2))
    expect(r.debtCount).toBe(1)
    expect(r.debtAmount).toBe(300)
  })

  it('a later payment pays off the oldest debt first', () => {
    const occ = lessons(3)
    const r = allocate([money('p1', '2026-11-20', 500)], occ)
    expect(r.allocations.get(occ[0].id)!.unpaid).toBe(0)
    expect(r.allocations.get(occ[1].id)!.unpaid).toBe(500)
  })

  it('package: one unit per lesson regardless of duration, earned = unit price', () => {
    const occ = lessons(3).map((o, i) => ({ ...o, duration: i === 1 ? 90 : 45 }))
    const r = allocate([pkg('pk', '2026-11-01', 3600, 8)], occ)
    expect(r.packages[0].left).toBe(5)
    expect(r.debtCount).toBe(0)
    expect(r.allocations.get(occ[0].id)!.earned).toBe(450)
  })

  it('package refund zeroes the remainder; later lessons become debt', () => {
    const occ = lessons(4)
    const refund: Payment = { id: 'r', studentId: 's1', date: '2026-11-10', kind: 'refund', amount: 2700, packageId: 'pk' }
    const r = allocate([pkg('pk', '2026-11-01', 3600, 8), refund], occ)
    expect(r.packages[0].left).toBe(0)
    expect(r.packages[0].refunded).toBe(true)
    // lessons on 2 and 9 Nov from the package; 16 and 23 Nov are debt
    expect(r.debtCount).toBe(2)
    expect(r.debtAmount).toBe(1000)
  })

  it('cancelled and missed lessons are not charged', () => {
    const lessonsData = [
      { id: scheduleLessonId('sch1', '2026-11-02'), studentId: 's1', scheduleId: 'sch1', plannedStart: '2026-11-02T16:00',
        start: '2026-11-02T16:00', duration: 60, status: 'cancelled' as const },
      { id: scheduleLessonId('sch1', '2026-11-09'), studentId: 's1', scheduleId: 'sch1', plannedStart: '2026-11-09T16:00',
        start: '2026-11-09T16:00', duration: 60, status: 'missed' as const },
    ]
    const ledger = buildLedger(data({ lessons: lessonsData }), '2026-11-17T00:00', '2026-11-30')
    expect(ledger.byStudent.get('s1')!.balance.debtCount).toBe(1) // only 16 Nov
  })
})

describe('finance', () => {
  it('received / earned / forecast / expected for a month', () => {
    const d = data({ payments: [money('p1', '2026-11-03', 1000)] })
    // now = 12 Nov: lessons 2, 9 Nov given; 16, 23, 30 Nov planned
    const ledger = buildLedger(d, '2026-11-12T00:00')
    const f = financeSummary(d, ledger, '2026-11-01', '2026-11-30')
    expect(f.received).toBe(1000)
    expect(f.earned).toBe(1000)
    expect(f.givenCount).toBe(2)
    expect(f.forecastEarned).toBe(2500)
    expect(f.expectedIncome).toBe(1500)
    expect(f.debtTotal).toBe(0)
  })

  it('prepaid money reduces expected income', () => {
    const d = data({ payments: [money('p1', '2026-11-01', 2000)] })
    const ledger = buildLedger(d, '2026-11-12T00:00')
    const f = financeSummary(d, ledger, '2026-11-01', '2026-11-30')
    expect(f.expectedIncome).toBe(500)
    expect(ledger.byStudent.get('s1')!.balance.prepaidLessons).toBe(2)
  })

  it('missed and cancelled lessons drop out of the forecast and are counted as skipped', () => {
    const mk = (date: string, status: 'missed' | 'cancelled') => ({
      id: scheduleLessonId('sch1', date), studentId: 's1', scheduleId: 'sch1',
      plannedStart: `${date}T16:00`, start: `${date}T16:00`, duration: 60, status,
    })
    // November Mondays: 2, 9, 16, 23, 30 → two of them skipped
    const d = data({ lessons: [mk('2026-11-09', 'missed'), mk('2026-11-23', 'cancelled')] })
    const ledger = buildLedger(d, '2026-11-01T00:00')
    const f = financeSummary(d, ledger, '2026-11-01', '2026-11-30')
    expect(f.forecastEarned).toBe(1500)
    expect(f.skippedCount).toBe(2)
  })

  it('a lesson moved to next month leaves this month and enters the next', () => {
    const moved = {
      id: scheduleLessonId('sch1', '2026-11-30'), studentId: 's1', scheduleId: 'sch1',
      plannedStart: '2026-11-30T16:00', start: '2026-12-01T16:00', duration: 60, status: 'planned' as const,
    }
    const d = data({ lessons: [moved] })
    const ledger = buildLedger(d, '2026-11-01T00:00', '2026-12-31')
    expect(financeSummary(d, ledger, '2026-11-01', '2026-11-30').forecastEarned).toBe(2000)
    expect(financeSummary(d, ledger, '2026-12-01', '2026-12-31').plannedCount).toBe(5) // 1 moved + Mondays 7, 14, 21, 28
  })

  it('splits earnings by subject; a lesson can override the schedule subject', () => {
    const sch = { ...schedule, subjectId: 'math' }
    const override = {
      id: scheduleLessonId('sch1', '2026-11-09'), studentId: 's1', scheduleId: 'sch1', plannedStart: '2026-11-09T16:00',
      start: '2026-11-09T16:00', duration: 60, status: 'done' as const, subjectId: 'eng',
    }
    const d = data({ schedules: [sch], lessons: [override] })
    const ledger = buildLedger(d, '2026-11-12T00:00')
    const f = financeSummary(d, ledger, '2026-11-01', '2026-11-30')
    const by = Object.fromEntries(f.bySubject.map((x) => [x.subjectId, x]))
    expect(by.math.earned).toBe(500)
    expect(by.math.planned).toBe(1500)
    expect(by.eng.earned).toBe(500)
  })
})

describe('demo data', () => {
  it('produces a realistic mix: a debt, a package in use, a prepayment', async () => {
    const { buildDemoData } = await import('../data/demo')
    const d = buildDemoData('2026-11-13')
    const ledger = buildLedger(d, '2026-11-13T20:00')
    const b = (id: string) => ledger.byStudent.get(id)!.balance
    expect(b('demo-st-petro').debtAmount).toBeGreaterThan(0)
    expect(b('demo-st-maria').packages[0].left).toBeGreaterThan(0)
    expect(b('demo-st-oleh').prepaidLessons).toBeGreaterThan(0)
    expect([...Object.values(d)].flat().every((x) => (x as { demo?: boolean }).demo)).toBe(true)
  })

  it('has 1–4 lessons on working days and a student away right now', async () => {
    const { buildDemoData } = await import('../data/demo')
    const d = buildDemoData('2026-11-13')
    // a regular week without breaks (14–20 Dec)
    const occ = getOccurrences(d, '2026-12-14', '2026-12-20', '2026-11-13T20:00').filter((o) => o.effectiveStatus === 'planned')
    const perDay = [1, 2, 3, 4, 5, 6, 7].map((wd) => occ.filter((o) => new Date(o.start).getDay() === wd % 7).length)
    expect(perDay).toEqual([3, 3, 4, 2, 1, 3, 0])
    const now = getOccurrences(d, '2026-11-16', '2026-11-16', '2026-11-13T20:00')
    expect(now.find((o) => o.studentId === 'demo-st-denys')?.effectiveStatus).toBe('paused')
  })
})

describe('breaks', () => {
  it('pauses scheduled lessons inside a student break: not billed, not forecast', () => {
    const d = data({ breaks: [{ id: 'b1', studentId: 's1', from: '2026-11-09', to: '2026-11-22' }] })
    const occ = getOccurrences(d, '2026-11-01', '2026-11-30', '2026-11-01T00:00')
    expect(occ.map((o) => o.effectiveStatus)).toEqual(['planned', 'paused', 'paused', 'planned', 'planned'])
    const ledger = buildLedger(d, '2026-11-01T00:00')
    const f = financeSummary(d, ledger, '2026-11-01', '2026-11-30')
    expect(f.forecastEarned).toBe(1500)
    expect(f.pausedCount).toBe(2)
  })

  it('past lessons in a break are not charged', () => {
    const d = data({ breaks: [{ id: 'b1', studentId: 's1', from: '2026-11-01', to: '2026-11-10' }] })
    const ledger = buildLedger(d, '2026-11-17T00:00')
    expect(ledger.byStudent.get('s1')!.balance.debtCount).toBe(1) // only 16 Nov
  })

  it("the tutor's vacation (no studentId) pauses everyone", () => {
    const d = data({ breaks: [{ id: 'v', from: '2026-11-16', to: '2026-11-16' }] })
    const occ = getOccurrences(d, '2026-11-16', '2026-11-16', '2026-11-01T00:00')
    expect(occ[0].effectiveStatus).toBe('paused')
    expect(occ[0].breakId).toBe('v')
  })

  it('a lesson explicitly saved during a break happens anyway ("came back earlier")', () => {
    const lesson = {
      id: scheduleLessonId('sch1', '2026-11-16'), studentId: 's1', scheduleId: 'sch1',
      plannedStart: '2026-11-16T16:00', start: '2026-11-16T16:00', duration: 60, status: 'planned' as const,
    }
    const d = data({ lessons: [lesson], breaks: [{ id: 'b1', studentId: 's1', from: '2026-11-09', to: '2026-11-22' }] })
    const occ = getOccurrences(d, '2026-11-16', '2026-11-16', '2026-11-01T00:00')
    expect(occ[0].effectiveStatus).toBe('planned')
  })
})

describe('birthdays', async () => {
  const { ageOn, birthdayInYear, birthdaysBetween } = await import('./people')
  it('computes age and handles 29 February', () => {
    expect(ageOn('2014-11-20', '2026-11-19')).toBe(11)
    expect(ageOn('2014-11-20', '2026-11-20')).toBe(12)
    expect(birthdayInYear('2012-02-29', 2026)).toBe('2026-02-28')
    expect(birthdayInYear('2012-02-29', 2028)).toBe('2028-02-29')
  })
  it('finds student and contact birthdays across the new year', () => {
    const d = data({
      students: [{ ...student, birthday: '2015-01-02', contacts: [{ id: 'm', role: 'Мама', name: 'Олена', birthday: '1985-12-30' }] }],
    })
    const ev = birthdaysBetween(d, '2026-12-28', '2027-01-05')
    expect(ev.map((e) => [e.date, e.name, e.age])).toEqual([
      ['2026-12-30', 'Олена', 41],
      ['2027-01-02', 'Петрик', 12],
    ])
  })
  it('reads the legacy single contact field', async () => {
    const { contactsOf } = await import('./people')
    expect(contactsOf({ ...student, contact: '@mom' })[0].telegram).toBe('mom')
    expect(contactsOf({ ...student, contact: '+380 67 000 00 00' })[0].phone).toBe('+380 67 000 00 00')
  })
})

describe('received vs earned', () => {
  it('splits the period earnings by when they were paid', () => {
    // Mondays in Nov: 2, 9, 16, 23, 30 (500 each); prepaid 1000 in Oct, 500 in Nov, 500 in Dec
    const d = data({
      payments: [money('p1', '2026-10-20', 1000), money('p2', '2026-11-10', 1000), money('p3', '2026-12-05', 500)],
    })
    const ledger = buildLedger(d, '2026-12-31T00:00', '2026-12-31')
    const f = financeSummary(d, ledger, '2026-11-01', '2026-11-30')
    expect(f.earned).toBe(2500)
    expect(f.gap).toEqual({ paidBefore: 1000, paidWithin: 1000, paidAfter: 500, unpaid: 0, receivedForOther: 0 })
    expect(f.received).toBe(1000)
  })
})

describe('end of studies', () => {
  it('keeps history and debts but stops lessons after endedAt', () => {
    const d = data({ students: [{ ...student, endedAt: '2026-11-10', archived: true }] })
    const occ = getOccurrences(d, '2026-11-01', '2026-11-30', '2026-11-20T00:00')
    expect(occ.map((o) => o.start)).toEqual(['2026-11-02T16:00', '2026-11-09T16:00'])
    const ledger = buildLedger(d, '2026-11-20T00:00')
    expect(ledger.byStudent.get('s1')!.balance.debtAmount).toBe(1000)
    const f = financeSummary(d, ledger, '2026-11-01', '2026-11-30')
    expect(f.earned).toBe(1000)
    expect(f.debtors).toHaveLength(1)
  })
})

describe('paid miss', () => {
  it('a missed lesson marked as paid is billed and earned', () => {
    const lesson = {
      id: scheduleLessonId('sch1', '2026-11-09'), studentId: 's1', scheduleId: 'sch1', plannedStart: '2026-11-09T16:00',
      start: '2026-11-09T16:00', duration: 60, status: 'missed' as const, chargeMissed: true,
    }
    const d = data({ lessons: [lesson] })
    const ledger = buildLedger(d, '2026-11-12T00:00')
    expect(ledger.byStudent.get('s1')!.balance.debtCount).toBe(2)
    const f = financeSummary(d, ledger, '2026-11-01', '2026-11-30')
    expect(f.earned).toBe(1000)
    expect(f.skippedCount).toBe(0)
  })
})

describe('backup', () => {
  it('round-trips all data and rejects foreign files', async () => {
    const { backupJson, parseBackup, lessonsCsv, paymentsCsv } = await import('../data/backup')
    const { buildDemoData } = await import('../data/demo')
    const d = buildDemoData('2026-11-13')
    const parsed = parseBackup(backupJson(d))
    expect(parsed.data).toEqual(d)
    expect(parsed.counts.students).toBe(d.students.length)
    expect(() => parseBackup('{"hello":1}')).toThrow(/не схожий/)
    expect(() => parseBackup('not json')).toThrow(/JSON/)
    const ledger = buildLedger(d, '2026-11-13T20:00')
    expect(lessonsCsv(d, ledger).split('\r\n')[0]).toBe('﻿Дата;Час;Учень;Предмет;Тривалість;Статус;Ціна, ₴;Не оплачено, ₴;Нотатка')
    expect(paymentsCsv(d).split('\r\n').length).toBe(d.payments.length + 1)
  })
})

describe('resume studies', () => {
  it('leaves the gap empty and restores the old slots from the return date', async () => {
    const { planResume } = await import('./studies')
    const ended = { ...student, endedAt: '2026-11-09', archived: true }
    const sch = { ...schedule, to: undefined }
    const d0 = data({ students: [ended], schedules: [sch], payments: [money('p', '2026-11-01', 1000)] })
    const plan = planResume(d0, ended, '2026-11-30', true)
    const d = data({
      students: [plan.student],
      schedules: [...plan.close, ...plan.create.map((c, i) => ({ ...c, id: `n${i}` }))],
      payments: d0.payments,
    })
    const occ = getOccurrences(d, '2026-11-01', '2026-12-07', '2026-12-01T00:00').map((o) => o.start)
    expect(occ).toEqual(['2026-11-02T16:00', '2026-11-09T16:00', '2026-11-30T16:00', '2026-12-07T16:00'])
    const ledger = buildLedger(d, '2026-11-29T00:00')
    expect(ledger.byStudent.get('s1')!.balance.debtCount).toBe(0)
  })

  it('a student archived by an old version stops at the last activity, not today', () => {
    const d = data({ students: [{ ...student, archived: true }], payments: [money('p', '2026-11-09', 1000)] })
    const ledger = buildLedger(d, '2026-11-30T00:00')
    expect(ledger.byStudent.get('s1')!.balance.debtCount).toBe(0)
  })
})

describe('archived by an old version and shown again', () => {
  const now = '2026-12-30T00:00'
  const archived = { ...student, archived: true }

  it('keeps the same bill', () => {
    const d = data({ students: [archived], payments: [money('p', '2026-11-09', 500)] })
    const shown = { ...settleEnd(d, archived, '2026-12-30'), archived: false }
    expect(shown.endedAt).toBe('2026-11-09')
    const balance = (s: typeof student) => buildLedger({ ...d, students: [s] }, now).byStudent.get('s1')!.balance.debtAmount
    expect(balance(shown)).toBe(balance(archived))
  })

  it('bills nothing for the time away after coming back', async () => {
    const { planResume } = await import('./studies')
    const d = data({ students: [archived], payments: [money('p', '2026-11-09', 1000)] })
    const plan = planResume(d, settleEnd(d, archived, '2026-12-30'), '2027-01-04', true)
    const after = { ...d, students: [plan.student], schedules: [...plan.close, ...plan.create.map((c, i) => ({ ...c, id: `n${i}` }))] }
    expect(plan.create).toHaveLength(1)
    expect(buildLedger(after, now).byStudent.get('s1')!.balance.debtCount).toBe(0)
  })

  it('leaves other students as they are', () => {
    expect(settleEnd(data(), student, '2026-12-30')).toBe(student)
  })
})

describe('lesson in progress', () => {
  it('counts as planned in finances', () => {
    const d = data()
    const f = financeSummary(d, buildLedger(d, '2026-11-09T16:30'), '2026-11-09', '2026-11-09')
    expect(f).toMatchObject({ earned: 0, forecastEarned: 500, expectedIncome: 500, plannedCount: 1 })
  })
})

describe('price of a saved lesson', () => {
  const s = { ...student, prices: [{ from: '2026-01-01', amount: 500 }, { from: '2026-11-15', amount: 600 }] }

  it('follows the new day when nothing was set by hand', () => {
    expect(priceToSave(s, '2026-11-16', undefined, null)).toBeUndefined()
  })

  it('keeps the lesson’s own or typed price', () => {
    expect(priceToSave(s, '2026-11-16', 450, null)).toBe(450)
    expect(priceToSave(s, '2026-11-16', undefined, '500')).toBe(500)
    expect(priceToSave(s, '2026-11-16', 450, '')).toBe(450)
    expect(priceToSave(s, '2026-11-16', 450, '600')).toBeUndefined()
  })
})

describe('refundable', () => {
  it('is the unused part of a package or the prepaid money', () => {
    const res = allocate([pkg('k', '2026-11-01', 2000, 3), money('m', '2026-11-02', 300)], [])
    expect(refundable(res, 'k')).toBe(2000)
    expect(refundable(res, '')).toBe(300)
    const used = allocate([pkg('k', '2026-11-01', 2000, 3)], getOccurrences(data(), '2026-11-02', '2026-11-02', '2026-11-03T00:00'))
    expect(refundable(used, 'k')).toBe(1333.33)
  })
})

describe('pauses over saved lessons', () => {
  const lesson: Lesson = { id: 'x', studentId: 's', start: '2027-01-11T15:00', duration: 60, status: 'planned' }
  const vacation = { id: 'v', from: '2027-01-08', to: '2027-01-15' }
  const own = { id: 'p', studentId: 's', from: '2027-01-11', to: '2027-01-17' }
  const cancelled: Lesson = { ...lesson, status: 'cancelled', pausedBy: 'p' }

  it('leaves a lesson saved on a day another pause covers', () => {
    const data = { ...emptyData(), lessons: [lesson], breaks: [vacation] }
    expect(lessonsUnderBreak(data, { studentId: 's', from: '2027-01-09', to: '2027-01-12' })).toEqual({ drop: [], cancel: [] })
  })

  it('brings a cancelled lesson back when the pause goes or no longer covers it', () => {
    const data = { ...emptyData(), lessons: [cancelled], breaks: [own] }
    const planned = [{ ...lesson, pausedBy: undefined }]
    expect(lessonsReleased(data, 'p')).toEqual(planned)
    expect(lessonsReleased(data, 'p', { ...own, from: '2027-01-12' })).toEqual(planned)
    expect(lessonsReleased(data, 'p', own)).toEqual([])
  })

  it('hands it to another pause that covers the day, and leaves other cancellations alone', () => {
    const data = { ...emptyData(), lessons: [cancelled, { ...lesson, id: 'y', status: 'cancelled' as const }], breaks: [own, vacation] }
    expect(lessonsReleased(data, 'p')).toEqual([{ ...cancelled, pausedBy: 'v' }])
  })
})

describe('resuming after an early archive', () => {
  it('does not bill the weeks of a slot that starts after the implied end', () => {
    const student = { id: 's', name: 'A', archived: true, prices: [{ from: '2000-01-01', amount: 500 }] }
    const slot = { id: 'c', studentId: 's', weekday: 1, time: '10:00', duration: 60, from: '2027-01-04' }
    const data: AppData = { ...emptyData(), students: [student], schedules: [slot], payments: [{ id: 'm', studentId: 's', date: '2027-01-01', kind: 'money', amount: 500 }] }
    const settled = settleEnd(data, student, '2027-12-29')
    expect(previousSlots(data, settled)).toHaveLength(1)
    for (const restore of [true, false]) {
      const plan = planResume(data, settled, '2027-12-29', restore)
      const schedules = [...data.schedules.map((s) => plan.close.find((c) => c.id === s.id) ?? s), ...plan.create.map((c) => ({ ...c, id: 'n' }))]
      const after = { ...data, students: [plan.student], schedules }
      expect(buildLedger(after, '2027-12-29T12:00').byStudent.get('s')!.balance.debtCount).toBe(0)
    }
  })
})

describe('pauses and the end of studies', () => {
  const ended = { id: 's', name: 'A', archived: false, prices: [], endedAt: '2026-12-28' }
  const cancelled: Lesson = { id: 'x', studentId: 's', start: '2027-01-11T15:00', duration: 60, status: 'cancelled', pausedBy: 'p' }
  const pause = { id: 'p', studentId: 's', from: '2027-01-08', to: '2027-01-15' }

  it('does not bring a lesson back for a student who has finished', () => {
    expect(lessonsReleased({ ...emptyData(), students: [ended], lessons: [cancelled], breaks: [pause] }, 'p')).toEqual([])
  })

  it('forgets the pause for lessons after the end, so a later return cannot revive them', () => {
    const data = { ...emptyData(), lessons: [cancelled, { ...cancelled, id: 'before', start: '2026-12-21T15:00' }] }
    expect(lessonsToDetach(data, 's', '2026-12-28')).toEqual([{ ...cancelled, pausedBy: undefined }])
  })
})

describe('a day added to a finished student', () => {
  const student = { id: 's', name: 'A', archived: false, prices: [], endedAt: '2026-12-14' }
  const added = { id: 'w', studentId: 's', weekday: 3, time: '10:00', duration: 60, from: '2027-02-03' }

  it('keeps its own later start on return', () => {
    const data = { ...emptyData(), students: [student], schedules: [added] }
    for (const restore of [true, false]) {
      const plan = planResume(data, student, '2027-01-04', restore)
      expect(plan.close).toEqual([])
      expect(plan.create).toEqual([])
    }
  })
})
