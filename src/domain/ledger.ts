import { allocate, cashAmount, round, studentBalance, type Allocation, type StudentBalance } from './billing'
import { addDays, datePart } from './dates'
import { currentPrice, earliestDate, getOccurrences, type Occurrence } from './occurrences'
import type { AppData, DateStr, DateTimeStr, Student } from './types'

export interface StudentLedger {
  student: Student
  price: number
  /** All of the student's lessons from the beginning up to the horizon. */
  occurrences: Occurrence[]
  /** Balance as of now (past charged lessons only). */
  balance: StudentBalance
  /** Allocation including future planned lessons — what will be prepaid vs owed. */
  forecast: Map<string, Allocation>
}

export interface Ledger {
  now: DateTimeStr
  horizon: DateStr
  byStudent: Map<string, StudentLedger>
}

/** Default horizon: ~3 months ahead, enough for the forecast of the current period. */
export function buildLedger(data: AppData, now: DateTimeStr, horizon?: DateStr): Ledger {
  const nowDate = datePart(now)
  const until = horizon && horizon > nowDate ? horizon : addDays(nowDate, 92)
  const all = getOccurrences(data, earliestDate(data, nowDate), until, now)

  const occByStudent = new Map<string, Occurrence[]>()
  for (const o of all) {
    const list = occByStudent.get(o.studentId) ?? []
    list.push(o)
    occByStudent.set(o.studentId, list)
  }

  const byStudent = new Map<string, StudentLedger>()
  for (const student of data.students) {
    const occurrences = occByStudent.get(student.id) ?? []
    const payments = data.payments.filter((p) => p.studentId === student.id)
    const price = currentPrice(student, nowDate)
    const balance = studentBalance(payments, occurrences, price, now)
    // planned = not over yet, so this includes the lesson going on right now
    const willBeCharged = occurrences.filter((o) => o.charged || o.effectiveStatus === 'planned')
    const forecast = allocate(payments, willBeCharged).allocations
    byStudent.set(student.id, { student, price, occurrences, balance, forecast })
  }

  return { now, horizon: until, byStudent }
}

export interface Debtor {
  student: Student
  count: number
  amount: number
}

export interface SubjectSplit {
  subjectId: string
  earned: number
  planned: number
  count: number
}

export interface FinanceSummary {
  /** Cash received in the period (payments − refunds). */
  received: number
  /** Value of lessons given in the period. */
  earned: number
  /** Earned + value of lessons still planned in the period. */
  forecastEarned: number
  /** Future lessons in the period not covered by prepayment — money still to come. */
  expectedIncome: number
  givenCount: number
  plannedCount: number
  /** Cancelled or missed lessons in the period — not counted anywhere. */
  skippedCount: number
  /** Scheduled lessons that fall into holidays / breaks — not counted anywhere. */
  pausedCount: number
  /** Earned + planned value per subject ('' = no subject). */
  bySubject: SubjectSplit[]
  /**
   * Why "received" ≠ "earned": how the period's given lessons were paid
   * and how much of the period's cash went to other periods.
   */
  gap: {
    /** given lessons paid by payments made before the period (prepayments, packages) */
    paidBefore: number
    /** … paid by payments made within the period */
    paidWithin: number
    /** … paid by payments made after the period (debt paid later) */
    paidAfter: number
    /** … still unpaid */
    unpaid: number
    /** cash received in the period that went to lessons outside it (prepay for later, old debts, or still unused) */
    receivedForOther: number
    /** given back to students in the period */
    refunded: number
  }
  /** Current total debt, independent of the period. */
  debtTotal: number
  debtors: Debtor[]
}

export function financeSummary(data: AppData, ledger: Ledger, from: DateStr, to: DateStr): FinanceSummary {
  let received = 0
  let refunded = 0
  for (const p of data.payments) {
    if (p.date < from || p.date > to) continue
    received += cashAmount(p)
    if (p.kind === 'refund') refunded += p.amount
  }
  const paymentDate = new Map(data.payments.map((p) => [p.id, p.date]))
  const gap = { paidBefore: 0, paidWithin: 0, paidAfter: 0, unpaid: 0, receivedForOther: 0 }

  let earned = 0
  let future = 0
  let expectedIncome = 0
  let givenCount = 0
  let plannedCount = 0
  let skippedCount = 0
  let pausedCount = 0
  let debtTotal = 0
  const subjects = new Map<string, SubjectSplit>()
  const split = (id: string | undefined) => {
    const key = id ?? ''
    let v = subjects.get(key)
    if (!v) subjects.set(key, (v = { subjectId: key, earned: 0, planned: 0, count: 0 }))
    return v
  }
  const debtors: Debtor[] = []

  for (const sl of ledger.byStudent.values()) {
    for (const o of sl.occurrences) {
      const d = datePart(o.start)
      if (d < from || d > to) continue
      if (o.effectiveStatus === 'cancelled' || (o.effectiveStatus === 'missed' && !o.charged)) {
        skippedCount++
        continue
      }
      if (o.effectiveStatus === 'paused') {
        pausedCount++
        continue
      }
      const alloc = sl.forecast.get(o.id)
      if (!alloc) continue
      const sp = split(o.subjectId)
      sp.count++
      if (o.charged) {
        earned += alloc.earned
        sp.earned += alloc.earned
        givenCount++
        for (const pb of alloc.paidBy) {
          const pd = paymentDate.get(pb.paymentId) ?? from
          if (pd < from) gap.paidBefore += pb.amount
          else if (pd > to) gap.paidAfter += pb.amount
          else gap.paidWithin += pb.amount
        }
        gap.unpaid += alloc.unpaid
      } else if (o.effectiveStatus === 'planned') {
        future += alloc.earned
        sp.planned += alloc.earned
        expectedIncome += alloc.unpaid
        plannedCount++
      }
    }
    if (sl.balance.debtAmount > 0) {
      debtTotal += sl.balance.debtAmount
      debtors.push({ student: sl.student, count: sl.balance.debtCount, amount: sl.balance.debtAmount })
    }
  }

  debtors.sort((a, b) => b.amount - a.amount)
  return {
    received: round(received),
    earned: round(earned),
    forecastEarned: round(earned + future),
    expectedIncome: round(expectedIncome),
    givenCount,
    plannedCount,
    skippedCount,
    pausedCount,
    bySubject: [...subjects.values()]
      .map((v) => ({ ...v, earned: round(v.earned), planned: round(v.planned) }))
      .sort((a, b) => b.earned + b.planned - (a.earned + a.planned)),
    gap: {
      paidBefore: round(gap.paidBefore),
      paidWithin: round(gap.paidWithin),
      paidAfter: round(gap.paidAfter),
      unpaid: round(gap.unpaid),
      receivedForOther: round(received + refunded - gap.paidWithin),
      refunded: round(refunded),
    },
    debtTotal: round(debtTotal),
    debtors,
  }
}
