import { describe, expect, it } from 'vitest'
import { allocate, isPriced, refundable, studentBalance } from './billing'
import { buildLedger, financeSummary } from './ledger'
import { getOccurrences, NO_SUBJECT, priceToSave, scheduleLessonId, settleEnd, withPrice, settledStarts } from './occurrences'
import { clean, emptyData } from '../data/store'
import { chargedByRestore, planRestore, unchargedByRestore } from './restore'
import { isValidRecord } from './validate'
import { chargedBy, moneyChange, chargedByResume, withBreakChange, withLesson, planEnd, planSlotRemoval, slotConflicts, lessonsReleased, lessonsKeptUnderBreak, lessonsUnderBreak, ownDetails, planResume, previousSlots, recordsOf, restorableSlots } from './studies'
import type { AppData, Lesson, Payment } from './types'

const student = { id: 's1', name: 'Петрик', prices: [{ from: '2026-01-01', amount: 500 }], archived: false }
// Mondays 16:00, 60 min, from Mon 2 Nov 2026
const schedule = { id: 'sch1', studentId: 's1', weekday: 1, time: '16:00', duration: 60, from: '2026-11-02' }

function data(partial: Partial<AppData> = {}): AppData {
  return { subjects: [], students: [student], schedules: [schedule], lessons: [], payments: [], breaks: [], notes: [], goals: [], ...partial }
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
  it('tells "all paid" from "no price"', () => {
    const held = (price: number) => studentBalance([{ id: 'p', studentId: 's', date: '2026-01-01', kind: 'money', amount: price }], [{ id: 'l', studentId: 's', start: '2026-01-02T10:00', price, charged: true } as never], 0, '2026-02-01T00:00')
    expect(isPriced(held(0), 0)).toBe(false)
    expect(isPriced(held(0), 500)).toBe(true)
    // only this lesson has a price of its own
    expect(isPriced(held(300), 0)).toBe(true)
  })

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

  it('a debt paid the day a package is bought does not use the package up, whatever the ids', () => {
    for (const [m, p] of [['a', 'b'], ['b', 'a']]) {
      const r = allocate([pkg(p, '2026-12-01', 3600, 8), money(m, '2026-12-01', 1500)], lessons(3))
      expect(r.packages[0].left).toBe(8)
      expect(r.moneyLeft).toBe(0)
    }
  })

  it('money that is not enough for a lesson does not keep a package from paying', () => {
    const r = allocate([money('m', '2026-10-01', 550), pkg('pk', '2026-10-02', 3200, 8)], lessons(3))
    expect(r.debtAmount).toBe(0)
    expect(r.packages[0].left).toBe(6)
    expect(r.moneyLeft).toBe(50)
  })

  it('a free lesson takes nothing from a package; without any price the package still counts', () => {
    const trial: Lesson = { id: scheduleLessonId('sch1', '2026-11-02'), studentId: 's1', scheduleId: 'sch1', plannedStart: '2026-11-02T16:00', start: '2026-11-02T16:00', duration: 60, status: 'planned', price: 0 }
    const held = (d: AppData) => getOccurrences(d, '2026-11-01', '2026-11-10', '2026-11-20T00:00')
    const free = allocate([pkg('pk', '2026-11-05', 4000, 8)], held(data({ lessons: [trial] })))
    expect(free.packages[0].left).toBe(7)
    expect(free.allocations.get(trial.id)).toMatchObject({ earned: 0, unpaid: 0 })
    expect(free.allocations.get(trial.id)!.packageId).toBeUndefined()
    const unpriced = allocate([pkg('pk', '2026-11-05', 4000, 8)], held(data({ students: [{ ...student, prices: [] }] })))
    expect(unpriced.packages[0].left).toBe(6)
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
    expect(f.gap).toEqual({ paidBefore: 1000, paidWithin: 1000, paidAfter: 500, unpaid: 0, receivedForOther: 0, refunded: 0 })
    expect(f.received).toBe(1000)
  })

  it('shows money given back apart, so that the parts add up to what was received', () => {
    const other = { ...student, id: 's2' }
    const d = data({
      students: [student, other],
      payments: [
        { ...money('a', '2026-10-20', 4000), studentId: 's2' },
        money('b', '2026-11-10', 2500),
        { id: 'r', studentId: 's2', date: '2026-11-12', kind: 'refund', amount: 1500 },
      ],
    })
    const f = financeSummary(d, buildLedger(d, '2026-12-31T00:00', '2026-12-31'), '2026-11-01', '2026-11-30')
    expect(f.received).toBe(1000)
    expect(f.gap.paidWithin + f.gap.receivedForOther - f.gap.refunded).toBe(f.received)
    expect(f.gap).toMatchObject({ paidWithin: 2500, receivedForOther: 0, refunded: 1500 })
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
    expect(() => parseBackup('{"hello":1}')).toThrow(/не\sсхожий/)
    expect(() => parseBackup('not json')).toThrow(/TutorWeek/)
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

describe('resuming with saved lessons and added days', () => {
  const student = { id: 's', name: 'A', archived: false, prices: [], endedAt: '2026-12-28' }
  const old = { id: 'c', studentId: 's', weekday: 1, time: '10:00', duration: 60, from: '2026-11-02', to: '2026-12-28' }
  const oneOff: Lesson = { id: 'x', studentId: 's', start: '2027-01-11T15:00', duration: 60, status: 'cancelled', pausedBy: 'p' }
  const slotted: Lesson = { ...oneOff, id: 'c_2027-01-11', scheduleId: 'c' }
  const data = { ...emptyData(), students: [student], schedules: [old], lessons: [oneOff, slotted], breaks: [{ id: 'p', from: '2027-01-11', to: '2027-01-11' }] }

  it('keeps the pause link when there is no gap', () => {
    expect(planResume(data, student, '2026-12-29', true).detach).toEqual([])
  })

  it('cuts it for lessons inside the gap and for those of a replaced slot', () => {
    expect(planResume(data, student, '2027-02-01', true).detach.map((l) => l.id)).toEqual(['x', 'c_2027-01-11'])
    expect(planResume(data, student, '2027-01-04', true).detach.map((l) => l.id)).toEqual(['c_2027-01-11'])
  })

  it('does not restore a time that an added day already takes over', () => {
    for (const resumeOn of ['2026-12-29', '2027-01-04']) {
      const added = { ...old, id: 'n', from: '2027-01-04', to: undefined }
      const plan = planResume({ ...data, schedules: [old, added] }, student, resumeOn, true)
      const after = [old, added].map((s) => plan.close.find((c) => c.id === s.id) ?? s).concat(plan.create.map((c) => ({ ...c, id: 'new' })))
      const lessons = getOccurrences({ ...emptyData(), students: [plan.student], schedules: after }, '2027-01-04', '2027-01-11', '2027-01-01T00:00')
      expect(lessons.map((o) => o.start)).toEqual(['2027-01-04T10:00', '2027-01-11T10:00'])
    }
  })

  it('offers only the days that restoring would actually start', () => {
    const later = { id: 'w', studentId: 's', weekday: 3, time: '10:00', duration: 60, from: '2027-02-03' }
    const d = { ...data, schedules: [old, later] }
    expect(restorableSlots(d, student, '2027-01-04').map((s) => s.id)).toEqual(['c'])
  })

  it('tells which saved lessons a new pause leaves alone', () => {
    const planned: Lesson = { ...oneOff, status: 'planned', pausedBy: undefined }
    const d = { ...emptyData(), lessons: [planned], breaks: [{ id: 'v', from: '2027-01-04', to: '2027-01-17' }] }
    expect(lessonsKeptUnderBreak(d, { studentId: 's', from: '2027-01-04', to: '2027-01-17' })).toEqual([planned])
  })
})

describe('verification findings', () => {
  const student = { id: 's', name: 'A', archived: false, prices: [], endedAt: '2026-12-28' }
  const old = { id: 'c', studentId: 's', weekday: 1, time: '10:00', duration: 60, from: '2026-11-02', to: '2026-12-28' }
  const added = { id: 'n', studentId: 's', weekday: 1, time: '10:00', duration: 60, from: '2027-02-01' }

  it('restores the old weekly day whatever order the schedules come in', () => {
    for (const schedules of [[old, added], [added, old]]) {
      expect(restorableSlots({ ...emptyData(), students: [student], schedules }, student, '2027-01-04').map((s) => s.id)).toEqual(['c'])
    }
  })

  it('cuts the pause link of a weekly day that does not go on', () => {
    const lesson: Lesson = { id: 'c_2027-01-11', studentId: 's', scheduleId: 'c', start: '2027-01-11T10:00', duration: 60, status: 'cancelled', pausedBy: 'p' }
    const data = { ...emptyData(), students: [student], schedules: [old], lessons: [lesson] }
    for (const resumeOn of ['2026-12-29', '2027-01-04']) {
      expect(planResume(data, student, resumeOn, false).detach.map((l) => l.id)).toEqual([lesson.id])
    }
  })

  it('cancels the lesson the pause was made from, even on a day another pause covers', () => {
    const schedule = { ...old, to: undefined }
    const kept: Lesson = { id: 'c_2027-01-04', studentId: 's', scheduleId: 'c', start: '2027-01-04T10:00', duration: 60, status: 'planned' }
    const data = { ...emptyData(), schedules: [schedule], lessons: [kept], breaks: [{ id: 'v', from: '2027-01-04', to: '2027-01-10' }] }
    const pause = { studentId: 's', from: '2027-01-04', to: '2027-01-10' }
    expect(lessonsUnderBreak(data, pause, undefined, kept.id)).toEqual({ drop: [], cancel: [{ ...kept, status: 'cancelled' }] })
    expect(lessonsKeptUnderBreak(data, pause, undefined, kept.id)).toEqual([])
  })
})

describe('the same weekly day added again after studies ended', () => {
  const student = { id: 's', name: 'A', archived: false, prices: [], endedAt: '2026-12-28' }
  const old = { id: 'a', studentId: 's', weekday: 1, time: '10:00', duration: 60, from: '2026-11-02', to: '2026-12-28' }
  const feb = { ...old, id: 'b', duration: 90, from: '2027-02-01', to: undefined }
  const mar = { ...feb, id: 'c', from: '2027-03-01' }
  const data = (...schedules: typeof feb[]) => ({ ...emptyData(), students: [student], schedules: [old, ...schedules] })

  it('restores the newest settings in effect by the return', () => {
    expect(planResume(data(feb), student, '2027-02-08', true).create.map((s) => s.duration)).toEqual([90])
  })

  it('offers nothing when the newer day starts on the return date', () => {
    expect(restorableSlots(data(feb), student, '2027-02-01')).toEqual([])
  })

  it('stops the restored day at the earliest newer one, in any data order', () => {
    for (const d of [data(feb, mar), data(mar, feb)]) {
      expect(planResume(d, student, '2027-01-04', true).create.map((s) => s.to)).toEqual(['2027-01-31'])
    }
  })
})

describe('money given back is not spent again', () => {
  const refund = (id: string, date: string, amount: number, packageId?: string): Payment => ({ id, studentId: 's1', date, kind: 'refund', amount, packageId })
  const balance = (payments: Payment[], now: string) => buildLedger(data({ payments }), now).byStudent.get('s1')!.balance

  it('leaves a lesson later on the day of a package refund unpaid', () => {
    // 3 Mondays held, 5 units given back on the morning of the fourth
    const b = balance([pkg('p', '2026-11-01', 4000, 8), refund('r', '2026-11-23', 2500, 'p')], '2026-11-23T20:00')
    expect([b.debtAmount, b.packageLeft]).toEqual([500, 0])
  })

  it('does the same for prepaid money', () => {
    const b = balance([money('m', '2026-11-01', 2000), refund('r', '2026-11-23', 500)], '2026-11-23T20:00')
    expect([b.debtAmount, b.moneyLeft]).toEqual([500, 0])
  })

  it('shows the debt of a lesson recorded after everything was returned', () => {
    const b = balance([money('m', '2026-11-01', 500), refund('r', '2026-11-01', 500)], '2026-11-03T12:00')
    expect([b.debtAmount, b.moneyLeft]).toEqual([500, 0])
  })
})

describe('ending studies', () => {
  // the Monday day was removed on 16 Nov and another time added that day
  const removed = planSlotRemoval(data(), schedule, '2026-11-16T10:00').schedule!
  const later = { id: 'new', studentId: 's1', weekday: 1, time: '18:00', duration: 60, from: '2026-11-16', subjectId: 'math' }

  it('offers a day that had not started yet, not the one the tutor removed', () => {
    const before = data({ schedules: [removed, later] })
    const plan = planEnd(before, student, '2026-11-15', true)
    expect(plan.schedules).toEqual([{ ...later, to: '2026-11-15' }])
    const ended = data({ students: [plan.student], schedules: [removed, ...plan.schedules] })
    expect(restorableSlots(ended, plan.student, '2026-11-18').map((s) => s.time)).toEqual(['18:00'])
    // back right after the end: it simply opens again; later than that, it starts on the return date
    expect(planResume(ended, plan.student, '2026-11-16', true).close).toEqual([later])
    expect(planResume(ended, plan.student, '2026-11-18', true).create.map((x) => [x.time, x.from])).toEqual([['18:00', '2026-11-18']])
  })

  it('keeps the own start of a day that begins after the return', () => {
    const future = { ...later, from: '2026-12-07' }
    const plan = planEnd(data({ schedules: [future] }), student, '2026-11-15', false)
    const ended = data({ students: [plan.student], schedules: plan.schedules })
    expect(planResume(ended, plan.student, '2026-11-25', true).close).toEqual([future])
  })

  it('removes planned lessons after the end and keeps given ones', () => {
    const lesson = (id: string, start: string, status: Lesson['status']): Lesson => ({ id, studentId: 's1', start, duration: 60, status })
    const plan = planEnd(data({ lessons: [lesson('a', '2026-11-20T10:00', 'planned'), lesson('b', '2026-11-20T12:00', 'done')] }), student, '2026-11-09', false)
    expect(plan.remove).toEqual(['a'])
  })
})

describe('price history', () => {
  const prices = [{ from: '2000-01-01', amount: 500 }, { from: '2026-12-10', amount: 600 }, { from: '2027-02-01', amount: 700 }]

  it('replaces the changes made since the new start and keeps a scheduled one', () => {
    expect(withPrice(prices, '2026-12-01', 550, '2026-12-30').map((p) => p.from).sort()).toEqual(['2000-01-01', '2026-12-01', '2027-02-01'])
  })

  it('keeps a later scheduled change when another is scheduled before it', () => {
    expect(withPrice(prices, '2027-01-01', 650, '2026-12-30').map((p) => p.from).sort()).toEqual(['2000-01-01', '2026-12-10', '2027-01-01', '2027-02-01'])
  })
})

describe('smaller rules', () => {
  it('does not take a lesson that has not started for a given one', () => {
    const lessons: Lesson[] = [{ id: 'x', studentId: 's1', start: '2026-12-31T10:00', duration: 60, status: 'done' }]
    const [o] = getOccurrences(data({ schedules: [], lessons }), '2026-12-31', '2026-12-31', '2026-12-30T12:00')
    expect([o.effectiveStatus, o.charged]).toEqual(['planned', false])
  })

  it('finds a repeated weekly day and another student at that time', () => {
    const slot = { studentId: 's1', weekday: 1, time: '16:00', duration: 60, from: '2026-12-01' }
    expect(slotConflicts(data(), slot).duplicate).toBe(true)
    expect(slotConflicts(data(), { ...slot, studentId: 's2', time: '16:30' }).others).toHaveLength(1)
    expect(slotConflicts(data(), { ...slot, studentId: 's2', time: '17:00' }).others).toHaveLength(0)
  })

  it('rejects impossible dates and negative amounts from a backup', () => {
    const payment = money('m', '2026-11-01', 500)
    expect(isValidRecord('payments', payment)).toBe(true)
    expect(isValidRecord('payments', { ...payment, date: '2026-13-45' })).toBe(false)
    expect(isValidRecord('payments', { ...payment, amount: -5 })).toBe(false)
    expect(isValidRecord('lessons', { id: 'x', studentId: 's1', start: '2026-11-01T99:99', duration: 60, status: 'planned' })).toBe(false)
  })
})

describe('saved lessons around an ending', () => {
  const moved: Lesson = {
    id: 'sch1_2026-11-09', studentId: 's1', scheduleId: 'sch1', plannedStart: '2026-11-09T16:00',
    start: '2026-11-20T16:00', duration: 60, status: 'planned',
  }
  const given = (d: AppData, now: string) => getOccurrences(d, '2026-11-01', '2026-12-31', now).filter((o) => o.charged)

  it('cancels a lesson moved past the end instead of bringing back its old day', () => {
    const before = data({ lessons: [moved] })
    const plan = planEnd(before, student, '2026-11-09', false)
    expect(plan.remove).toEqual([])
    const after = data({ students: [plan.student], schedules: plan.schedules, lessons: plan.cancel })
    expect(given(after, '2026-12-30T12:00').map((o) => o.start)).toEqual(['2026-11-02T16:00'])
  })

  it('does not repeat a saved lesson when the day starts again', () => {
    const cancelled: Lesson = { ...moved, id: 'sch1_2026-12-07', plannedStart: '2026-12-07T16:00', start: '2026-12-07T16:00', status: 'cancelled' }
    const d = data({
      schedules: [{ ...schedule, to: '2026-11-23' }, { ...schedule, id: 'again', from: '2026-11-30' }],
      lessons: [cancelled],
    })
    const day = getOccurrences(d, '2026-12-07', '2026-12-07', '2026-12-30T12:00')
    expect(day.map((o) => o.status)).toEqual(['cancelled'])
  })

  it('takes what a package cannot give back out of the money', () => {
    const payments: Payment[] = [
      money('m', '2026-11-01', 500), pkg('p', '2026-11-01', 1000, 2),
      { id: 'r', studentId: 's1', date: '2026-11-01', kind: 'refund', amount: 1500, packageId: 'p' },
    ]
    const b = buildLedger(data({ payments }), '2026-11-03T12:00').byStudent.get('s1')!.balance
    expect([b.debtAmount, b.moneyLeft]).toEqual([500, 0])
  })
})

describe('old data and resuming around a pause', () => {
  it('offers weekly days saved without a start date', () => {
    const bare = (id: string, weekday: number) => ({ id, studentId: 's1', weekday, time: '16:00', duration: 60 }) as typeof schedule
    const d = data({ students: [{ ...student, archived: true }], schedules: [bare('a', 1), bare('b', 3)] })
    expect(previousSlots(d, d.students[0]).map((s) => s.id)).toEqual(['a', 'b'])
    expect(() => planResume(d, d.students[0], '2026-12-28', true)).not.toThrow()
  })

  it('gives back a lesson whose pause was removed while studies were over', () => {
    const paused: Lesson = {
      id: 'sch1_2027-01-04', studentId: 's1', scheduleId: 'sch1', plannedStart: '2027-01-04T16:00', start: '2027-01-04T16:00',
      duration: 60, status: 'cancelled', pausedBy: 'gone',
    }
    const ended = { ...student, endedAt: '2026-12-28' }
    const plan = planResume(data({ students: [ended], schedules: [{ ...schedule, to: '2026-12-28' }], lessons: [paused] }), ended, '2027-01-01', true)
    expect(plan.detach).toEqual([{ ...paused, status: 'planned', pausedBy: undefined }])
  })
})

describe('a subject cleared on one lesson', () => {
  it('stays cleared after being stored', () => {
    const lesson: Lesson = { id: 'sch1_2026-11-09', studentId: 's1', scheduleId: 'sch1', start: '2026-11-09T16:00', duration: 60, status: 'done', subjectId: NO_SUBJECT }
    const d = data({ schedules: [{ ...schedule, subjectId: 'math' } as typeof schedule], lessons: [clean(lesson)] })
    expect(getOccurrences(d, '2026-11-09', '2026-11-09', '2026-12-30T12:00')[0].subjectId).toBeUndefined()
  })
})

describe('what resetting a lesson to the schedule loses', () => {
  const lesson: Lesson = { id: 'sch1_2026-11-09', studentId: 's1', scheduleId: 'sch1', plannedStart: '2026-11-09T16:00', start: '2026-11-09T18:00', duration: 60, status: 'cancelled' }
  const own = (patch: Partial<Lesson>, subjectId?: string) =>
    ownDetails(data({ schedules: [{ ...schedule, subjectId }], lessons: [{ ...lesson, ...patch }] }), lesson.id)

  it('names what was set for this lesson only', () => {
    expect(own({ subjectId: 'x', duration: 90, price: 0, note: 'Important' }, 'm')).toEqual(['subject', 'duration', 'price', 'note'])
    expect(own({ subjectId: NO_SUBJECT }, 'm')).toEqual(['subject'])
  })

  it('says what losing a lower price adds to the debt', () => {
    const d = data({ lessons: [{ ...lesson, status: 'done', price: 0 }] })
    // Mondays 2, 9 and 16 November
    expect(moneyChange(d, withLesson(d, lesson.id), '2026-11-20T12:00')).toEqual({ count: 0, amount: 0, dearer: 500, debt: 1500, students: 1 })
  })

  it('names nothing when only the time or the status changed', () => {
    expect(own({}, 'm')).toEqual([])
    expect(own({ subjectId: 'm' }, 'm')).toEqual([])
    expect(ownDetails(data(), 'none')).toEqual([])
  })
})

describe('what a return would charge', () => {
  const ended = { ...student, endedAt: '2026-12-07' }
  const d = data({ students: [ended], schedules: [{ ...schedule, to: '2026-12-07' }] })

  it('counts the lessons since a return date in the past', () => {
    // Mondays 14, 21 and 28 December
    expect(chargedByResume(d, ended, '2026-12-10', true, '2026-12-30T12:00')).toMatchObject({ count: 3, amount: 1500 })
  })

  it('charges nothing for a return from today or without the old days', () => {
    expect(chargedByResume(d, ended, '2026-12-30', true, '2026-12-30T12:00').count).toBe(0)
    expect(chargedByResume(d, ended, '2026-12-10', false, '2026-12-30T12:00').count).toBe(0)
  })
})

describe('what a change to past days would charge', () => {
  // Mondays from 30 November; a pause over 7, 14, 21 and 28 December
  const pause = { id: 'p', studentId: 's1', from: '2026-12-07', to: '2026-12-29' }
  const d = data({ schedules: [{ ...schedule, from: '2026-11-30' }], breaks: [pause] })
  const now = '2026-12-30T12:00'

  it('counts the lessons a removed pause brings back', () => {
    expect(chargedBy(d, withBreakChange(d, pause, undefined), now)).toEqual({ count: 4, amount: 2000, debt: 2500, students: 1 })
  })

  it('counts the lessons a shortened pause brings back', () => {
    expect(chargedBy(d, withBreakChange(d, pause, { ...pause, to: '2026-12-07' }), now)).toMatchObject({ count: 3, amount: 1500 })
  })

  it('charges nothing when the pause only grows', () => {
    expect(chargedBy(d, withBreakChange(d, pause, { ...pause, to: '2027-01-15' }), now).count).toBe(0)
  })

  it('includes a saved lesson the pause had cancelled', () => {
    const cancelled: Lesson = { id: 'x', studentId: 's1', start: '2026-12-10T10:00', duration: 60, status: 'cancelled', pausedBy: 'p' }
    const withSaved = { ...d, lessons: [cancelled] }
    expect(chargedBy(withSaved, withBreakChange(withSaved, pause, undefined), now).count).toBe(5)
  })

  it('counts a past lesson that a dropped saved copy returns to the schedule', () => {
    const cancelled: Lesson = { id: 'sch1_2026-11-30', studentId: 's1', scheduleId: 'sch1', plannedStart: '2026-11-30T16:00', start: '2026-11-30T16:00', duration: 60, status: 'cancelled' }
    const withSaved = { ...d, lessons: [cancelled] }
    expect(chargedBy(withSaved, withLesson(withSaved, cancelled.id), now).count).toBe(1)
  })
})

describe('money a change adds without new lessons showing', () => {
  const now = '2026-11-20T12:00'
  const withPriceList = (d: AppData, prices: typeof student.prices) => ({ ...d, students: [{ ...student, prices }] })

  it('counts what a raise dated back adds to held lessons', () => {
    // Mondays 2, 9 and 16 November
    const d = data()
    const after = withPriceList(d, withPrice(student.prices, '2026-11-09', 700, '2026-11-20'))
    expect(moneyChange(d, after, now)).toEqual({ count: 0, amount: 0, dearer: 400, debt: 1900, students: 1 })
  })

  it('counts nothing for a price that starts later or goes down', () => {
    const d = data()
    expect(moneyChange(d, withPriceList(d, withPrice(student.prices, '2026-12-01', 700, '2026-11-20')), now).dearer).toBe(0)
    expect(moneyChange(d, withPriceList(d, withPrice(student.prices, '2026-11-09', 300, '2026-11-20')), now).dearer).toBe(0)
  })

  it('cancels, not removes, a moved lesson that a newer day at the same time would replace', () => {
    const old = { ...schedule, to: '2026-11-08' }
    const next = { ...schedule, id: 'sch2', from: '2026-11-09' }
    const moved: Lesson = { id: 'sch1_2026-11-16', studentId: 's1', scheduleId: 'sch1', plannedStart: '2026-11-16T16:00', start: '2026-11-25T16:00', duration: 60, status: 'planned' }
    const d = data({ schedules: [old, next], lessons: [moved] })
    const plan = planEnd(d, student, '2026-11-20', false)
    expect(plan.remove).toEqual([])
    expect(plan.cancel).toMatchObject([{ id: moved.id, status: 'cancelled' }])
  })
})

describe('nothing runs twice', () => {
  const ended = { ...student, endedAt: '2026-11-30' }
  const closed = { ...schedule, to: '2026-11-30' }

  it('refuses the same day added twice to a student who has finished', () => {
    const next = { ...schedule, id: 'n1', from: '2026-12-07' }
    const d = data({ students: [ended], schedules: [closed, next] })
    expect(slotConflicts(d, { ...next, from: '2026-12-07' }).duplicate).toBe(true)
    expect(slotConflicts(data({ students: [ended], schedules: [closed] }), next).duplicate).toBe(false)
  })

  it('keeps one of two such days when the student returns', () => {
    const now = '2026-12-31T00:00'
    for (const from of ['2026-12-07', '2026-12-14']) {
      const d = data({ students: [ended], schedules: [closed, { ...schedule, id: 'n1', from: '2026-12-07' }, { ...schedule, id: 'n2', from }] })
      expect(chargedByResume(d, ended, '2026-12-07', false, now).count).toBe(4)
    }
    // back without a gap
    const d = data({ students: [{ ...student, endedAt: '2026-12-06' }], schedules: [{ ...schedule, id: 'n1', from: '2026-11-23' }, { ...schedule, id: 'n2', from: '2026-12-07' }] })
    expect(chargedByResume(d, d.students[0], '2026-12-07', true, now).count).toBe(4)
  })

  it('keeps one of two such days saved without a start, and what was billed before', () => {
    const now = '2026-12-31T00:00'
    const bare = (id: string) => ({ ...schedule, id, from: undefined as never })
    const back = { ...student, endedAt: '2026-11-30' }
    const d = data({ students: [back], schedules: [bare('n1'), bare('n2')], payments: [money('m', '2026-11-02', 500)] })
    const dated = { ...d, schedules: settledStarts(d, '2026-12-31') }
    for (const resumeOn of ['2026-12-01', '2026-12-07']) {
      for (const x of [d, dated]) {
        const plan = planResume(x, back, resumeOn, true)
        const after = {
          ...x,
          students: [plan.student],
          schedules: x.schedules.map((s) => plan.close.find((c) => c.id === s.id) ?? s).concat(plan.create.map((c) => ({ ...c, id: 'new' }))),
        }
        const perDay = (from: string, to: string) => getOccurrences(after, from, to, now).length
        expect(perDay('2026-11-01', '2026-11-30')).toBe(10)
        expect(perDay('2026-12-01', '2026-12-31')).toBe(4)
      }
    }
  })

  it('keeps what two such days with different starts have billed', () => {
    const back = { ...student, endedAt: '2026-11-30' }
    const d = data({ students: [back], schedules: [schedule, { ...schedule, id: 'n2', from: '2026-11-16' }] })
    const plan = planResume(d, back, '2026-12-01', true)
    const after = { ...d, students: [plan.student], schedules: d.schedules.map((s) => plan.close.find((c) => c.id === s.id) ?? s) }
    const lessons = (from: string, to: string) => getOccurrences(after, from, to, '2026-12-31T00:00').length
    expect([lessons('2026-11-01', '2026-11-30'), lessons('2026-12-01', '2026-12-31')]).toEqual([8, 4])
  })

  it('does not run a day added and removed after the end beside the restored one', () => {
    const now = '2026-12-31T00:00'
    const back = (resumeOn: string, removed: { from: string; to: string }, endedAt = '2026-11-30') => {
      const d = data({ students: [{ ...student, endedAt }], schedules: [{ ...schedule, to: endedAt }, { ...schedule, id: 'n1', ...removed, removed: true }] })
      const plan = planResume(d, d.students[0], resumeOn, true)
      const after = {
        ...d,
        students: [plan.student],
        schedules: d.schedules.map((s) => plan.close.find((c) => c.id === s.id) ?? s).concat(plan.create.map((c) => ({ ...c, id: 'new' }))),
      }
      return getOccurrences(after, '2026-11-01', '2026-12-31', now).map((o) => o.start.slice(5, 10))
    }
    const mondays = ['11-02', '11-09', '11-16', '11-23', '11-30', '12-07', '12-14', '12-21', '12-28']
    expect(back('2026-12-07', { from: '2026-12-14', to: '2026-12-22' })).toEqual(mondays)
    // back without a gap: the old day goes on
    expect(back('2026-12-01', { from: '2026-12-14', to: '2026-12-22' })).toEqual(mondays)
    // both would start on the day of the return
    expect(back('2026-12-28', { from: '2026-12-28', to: '2026-12-30' })).toEqual([...mondays.slice(0, 5), '12-28'])
  })

  it('a weekly day without a start begins with the own records of the student', () => {
    const other = { ...student, id: 's2' }
    const bare = { ...schedule, from: undefined as never }
    const d = data({ students: [student, other], schedules: [bare], payments: [money('m', '2026-11-02', 500), { ...money('o', '2025-01-01', 500), studentId: 's2' }] })
    expect(buildLedger(d, '2026-11-17T00:00').byStudent.get('s1')!.balance.debtCount).toBe(2)
  })
})

describe('a weekly day without a start', () => {
  it('gets one that a payment recorded later does not move', () => {
    const bare = { ...schedule, from: undefined as never }
    const d = data({ schedules: [bare], payments: [{ ...money('o', '2026-11-02', 1), studentId: 's2' }] })
    const settled = { ...d, schedules: settledStarts(d, '2026-12-01') }
    expect(settled.schedules).toEqual([{ ...bare, from: '2026-11-02' }])
    const paid = { ...settled, payments: [...d.payments, money('p', '2026-12-01', 500)] }
    const owed = (x: AppData) => buildLedger(x, '2026-12-01T00:00').byStudent.get('s1')!.balance.debtCount
    expect(owed(d)).toBe(5)
    expect(owed(paid)).toBe(4)
    expect(settledStarts(settled, '2026-12-01')).toEqual([])
  })
})

describe('restoring a backup', () => {
  const now = '2026-12-31T00:00'
  const debt = (d: AppData) => buildLedger(d, now).byStudent.get('s1')!.balance.debtCount
  const restore = (d: AppData, copy: AppData) => {
    const plan = planRestore(d, copy, '2026-12-31')
    const over = <T extends { id: string }>(a: T[], b: T[]) => [...a.filter((x) => !b.some((y) => y.id === x.id)), ...b]
    const after = { ...d, students: over(d.students, plan.students), schedules: over(d.schedules, plan.schedules), payments: over(d.payments, plan.payments) }
    return { after, charged: chargedByRestore(d, plan, now) }
  }

  it('does not run a day beside the one that replaced it', () => {
    const d = data({ schedules: [{ ...schedule, to: '2026-11-30', removed: true }, { ...schedule, id: 'n', time: '17:00', from: '2026-12-01' }] })
    const { after, charged } = restore(d, data())
    expect(debt(after)).toBe(debt(d))
    expect(charged.count).toBe(0)
    // the old day was deleted altogether, and the new one has its time
    const gone = data({ schedules: [{ ...schedule, id: 'n' }] })
    expect(debt(restore(gone, data()).after)).toBe(debt(gone))
  })

  it('says what a student who had finished will be billed', () => {
    const d = data({ students: [{ ...student, endedAt: '2026-11-30' }], schedules: [{ ...schedule, to: '2026-11-30' }] })
    const { after, charged } = restore(d, data())
    expect(charged).toMatchObject({ count: 4, amount: 2000, debt: 4500 })
    expect(debt(after)).toBe(9)
  })

  it('does not move the end of studies of an early archive', () => {
    const early = data({ students: [{ ...student, archived: true }], payments: [money('a', '2026-11-09', 1000)] })
    const d = { ...early, students: [{ ...student, archived: true, endedAt: '2026-11-09' }], payments: [...early.payments, money('b', '2026-12-28', 500)] }
    expect(debt(restore(d, early).after)).toBe(0)
    expect(debt(restore({ ...d, students: [student] }, early).after)).toBe(0)
  })

  it('does not bring back a day deleted before it had run, nor what was planned under it', () => {
    const planned: Lesson = { id: 'l', studentId: 's1', scheduleId: schedule.id, plannedStart: '2026-12-07T18:00', start: '2026-12-08T18:00', duration: 60, status: 'planned' }
    const copy = data({ lessons: [planned] })
    const d = data({ schedules: [{ ...schedule, id: 'n', weekday: 4, time: '17:00' }] })
    const plan = planRestore(d, copy, '2026-12-31')
    expect(plan.schedules).toEqual([])
    expect(plan.lessons).toEqual([])
    expect(chargedByRestore(d, plan, now).count).toBe(0)
    // the student got no other days: the backup is the only schedule there is
    expect(planRestore(data({ schedules: [] }), copy, '2026-12-31')).toEqual(copy)
  })

  it('keeps a student who has come back since the copy', () => {
    const copy = data({ students: [{ ...student, endedAt: '2026-11-30' }], schedules: [{ ...schedule, to: '2026-11-30' }] })
    const added = data({ schedules: [...copy.schedules, { ...schedule, id: 'n', from: '2026-12-07' }] })
    // back right after the end: the same day goes on
    const reopened = data()
    for (const d of [added, reopened]) {
      const plan = planRestore(d, copy, '2026-12-31')
      expect(plan.students[0].endedAt).toBeUndefined()
      expect(debt(restore(d, copy).after)).toBe(debt(d))
      expect(unchargedByRestore(d, plan, now).count).toBe(0)
    }
    // finished again later: with the later end
    const again = { ...added, students: [{ ...student, endedAt: '2026-12-14' }] }
    expect(planRestore(again, copy, '2026-12-31').students[0].endedAt).toBe('2026-12-14')
  })

  it('says which lessons will stop counting', () => {
    const copy = data({ schedules: [{ ...schedule, to: '2026-11-30' }] })
    const plan = planRestore(data(), copy, '2026-12-31')
    expect(unchargedByRestore(data(), plan, now)).toEqual({ count: 4, amount: 2000 })
  })

  it('says how the price of held lessons will change', () => {
    // nine Mondays; from 7 December, four of them, another price
    const cheaper = data({ students: [{ ...student, prices: withPrice(student.prices, '2026-12-07', 400, '2026-12-31') }] })
    const told = (d: AppData, copy: AppData) => chargedByRestore(d, planRestore(d, copy, '2026-12-31'), now)
    expect(told(cheaper, data())).toEqual({ count: 0, amount: 0, dearer: 400, cheaper: 0, debt: 4500, students: 1 })
    expect(told(data(), cheaper)).toMatchObject({ dearer: 0, cheaper: 400, debt: 0 })
    expect(told(data(), data())).toMatchObject({ dearer: 0, cheaper: 0 })
    // one student each way
    const other = (d: AppData, from: AppData): AppData => ({
      ...d,
      students: [...d.students, { ...from.students[0], id: 's2' }],
      schedules: [schedule, { ...schedule, id: 'sch2', studentId: 's2' }],
    })
    expect(told(other(cheaper, data()), other(data(), cheaper))).toMatchObject({ dearer: 400, cheaper: 400, debt: 4500, students: 1 })
  })

  it('counts the debt of everyone it bills or makes dearer, each once', () => {
    const second = { ...student, id: 's2' }
    const days = [schedule, { ...schedule, id: 'sch2', studentId: 's2' }]
    const lower = withPrice(student.prices, '2026-12-07', 400, '2026-12-31')
    const copy = data({ students: [student, second], schedules: days })
    const told = (d: AppData) => chargedByRestore(d, planRestore(d, copy, '2026-12-31'), now)
    // the first gets four lessons back, the second a higher price
    const apart = { ...copy, students: [{ ...student, endedAt: '2026-11-30' }, { ...second, prices: lower }], schedules: [{ ...schedule, to: '2026-11-30' }, days[1]] }
    expect(told(apart)).toMatchObject({ count: 4, amount: 2000, dearer: 400, debt: 9000, students: 2 })
    // both at once for one student
    const higher = withPrice([{ from: '2026-01-01', amount: 400 }], '2026-12-07', 500, '2026-12-31')
    const same = { ...apart, students: [{ ...student, endedAt: '2026-11-30', prices: higher }, second] }
    expect(told(same)).toMatchObject({ count: 4, dearer: 500, debt: 4500, students: 1 })
  })

  it('restores into an empty app exactly as it was, without a warning', () => {
    const copy = data()
    expect(planRestore(data({ students: [], schedules: [] }), copy, '2026-12-31')).toEqual(copy)
    expect(chargedByRestore(data({ students: [], schedules: [] }), copy, now).count).toBe(0)
  })
})

describe('deleting a student for good', () => {
  it('takes all their records and nobody else’s', () => {
    const d = data({
      students: [student, { ...student, id: 's2' }],
      payments: [money('a', '2026-11-03', 1), { ...money('b', '2026-11-03', 1), studentId: 's2' }],
      breaks: [{ id: 'mine', from: '2026-11-03', to: '2026-11-04' }, { id: 'own', studentId: 's1', from: '2026-11-03', to: '2026-11-04' }],
      notes: [{ id: 'n', studentId: 's1', date: '2026-11-03', text: 'x' }, { id: 'general', date: '2026-11-03', text: 'y' }],
      goals: [{ id: 'g', studentId: 's1', title: 'x', state: 'now', order: 1, topics: [] }, { id: 'g2', studentId: 's2', title: 'x', state: 'now', order: 1, topics: [] }],
    })
    expect(recordsOf(d, 's1').map((r) => r.id)).toEqual(['g', 'n', 'own', 'a', 'sch1', 's1'])
  })
})
