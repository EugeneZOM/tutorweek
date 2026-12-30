import type { Occurrence } from './occurrences'
import type { DateTimeStr, Payment } from './types'

/** How a charged lesson was paid for. */
export interface Allocation {
  /** UAH of the lesson price still unpaid (0 = fully paid). */
  unpaid: number
  /** Set when the lesson was covered by a package unit. */
  packageId?: string
  /** What the tutor earned for this lesson (package unit price or lesson price). */
  earned: number
  /** Which payments covered it and how much of each (package: unit price). */
  paidBy: { paymentId: string; amount: number }[]
}

export interface PackageState {
  paymentId: string
  date: string
  total: number
  left: number
  unitPrice: number
  refunded: boolean
}

export interface BillingResult {
  allocations: Map<string, Allocation>
  moneyLeft: number
  packages: PackageState[]
  debtCount: number
  debtAmount: number
}

interface MoneyCredit {
  kind: 'money'
  id: string
  date: string
  left: number
}
interface PackageCredit {
  kind: 'package'
  state: PackageState
}
type Credit = MoneyCredit | PackageCredit

const EPS = 0.005

const KIND_ORDER: Record<Payment['kind'], number> = { money: 0, package: 1, refund: 2 }

/**
 * FIFO allocation of a single student's payments to their charged lessons.
 *
 * - Lessons are processed chronologically; each takes from the oldest credit that has something left,
 *   so a new payment first pays off the oldest debt.
 * - Payments of one day: money goes before packages, so a debt settled together with buying a package
 *   does not use the package up. Which was entered first is not known.
 * - Package: 1 unit per lesson regardless of duration; earned = amount / lessonsCount.
 * - Money: lesson takes its price, possibly from several money credits; shortfall stays as debt.
 * - Money older than a package that is not enough for the whole lesson waits: the package pays.
 * - A lesson made free for a student who has a price takes nothing, not even from a package.
 * - A refund is set aside before any lesson is paid, so money or units that were given back can't pay
 *   for a lesson later on (one held after the refund that day, or one recorded afterwards).
 *   Money comes from the newest payments made by the refund's date, then from later ones.
 * - Refund with packageId also closes the package's remainder from the refund date on.
 */
export function allocate(payments: Payment[], charged: Occurrence[]): BillingResult {
  const sortedPayments = [...payments].sort((a, b) => a.date.localeCompare(b.date) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.id.localeCompare(b.id))
  const credits: Credit[] = []
  const packagesById = new Map<string, PackageState>()
  const refunds: Payment[] = []

  for (const p of sortedPayments) {
    if (p.kind === 'money') {
      credits.push({ kind: 'money', id: p.id, date: p.date, left: p.amount })
    } else if (p.kind === 'package') {
      const total = Math.max(1, p.lessonsCount ?? 1)
      const state: PackageState = {
        paymentId: p.id,
        date: p.date,
        total,
        left: total,
        unitPrice: p.amount / total,
        refunded: false,
      }
      packagesById.set(p.id, state)
      credits.push({ kind: 'package', state })
    } else {
      refunds.push(p)
    }
  }

  refunds.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  for (const r of refunds) {
    let toTake = r.amount
    if (r.packageId) {
      const pkg = packagesById.get(r.packageId)
      if (pkg && pkg.unitPrice > 0) {
        const value = pkg.left * pkg.unitPrice
        pkg.left -= Math.min(pkg.left, Math.floor((r.amount + EPS) / pkg.unitPrice))
        // more than the package could give back: the rest comes out of the money
        toTake = Math.max(0, r.amount - value)
      } else toTake = 0
    }
    const money = credits.filter((c) => c.kind === 'money')
    const before = money.filter((c) => c.date <= r.date).reverse()
    for (const c of [...before, ...money.filter((c) => c.date > r.date)]) {
      const take = Math.min(c.left, toTake)
      c.left -= take
      toTake -= take
    }
  }

  // Merge lessons and refunds into one timeline; refunds on the same day apply after that day's lessons.
  type Event = { at: string; lesson?: Occurrence; refund?: Payment }
  const events: Event[] = [
    ...charged.map((o) => ({ at: o.start, lesson: o })),
    ...refunds.filter((r) => r.packageId).map((r) => ({ at: `${r.date}T99:99`, refund: r })),
  ].sort((a, b) => a.at.localeCompare(b.at))

  const allocations = new Map<string, Allocation>()
  const hasLeft = (c: Credit) => (c.kind === 'money' ? c.left > EPS : c.state.left > 0)

  for (const ev of events) {
    if (ev.refund) {
      const pkg = packagesById.get(ev.refund.packageId!)
      if (pkg) {
        pkg.left = 0
        pkg.refunded = true
      }
      continue
    }

    const lesson = ev.lesson!
    if (lesson.free) {
      allocations.set(lesson.id, { unpaid: 0, earned: 0, paidBy: [] })
      continue
    }
    const nextPackage = credits.findIndex((c) => c.kind === 'package' && hasLeft(c))
    if (nextPackage >= 0) {
      const older = credits.slice(0, nextPackage).reduce((sum, c) => sum + (c.kind === 'money' ? c.left : 0), 0)
      if (lesson.price <= EPS || older + EPS < lesson.price) {
        const { state } = credits[nextPackage] as PackageCredit
        state.left -= 1
        allocations.set(lesson.id, {
          unpaid: 0,
          packageId: state.paymentId,
          earned: state.unitPrice,
          paidBy: [{ paymentId: state.paymentId, amount: state.unitPrice }],
        })
        continue
      }
    }
    let need = lesson.price
    const paidBy: Allocation['paidBy'] = []
    for (const c of credits) {
      if (need <= EPS) break
      if (c.kind !== 'money' || c.left <= EPS) continue
      const take = Math.min(c.left, need)
      c.left -= take
      need -= take
      paidBy.push({ paymentId: c.id, amount: take })
    }
    allocations.set(lesson.id, { unpaid: need > EPS ? need : 0, earned: lesson.price, paidBy })
  }

  let moneyLeft = 0
  for (const c of credits) if (c.kind === 'money') moneyLeft += c.left

  let debtCount = 0
  let debtAmount = 0
  for (const a of allocations.values()) {
    if (a.unpaid > EPS) {
      debtCount++
      debtAmount += a.unpaid
    }
  }

  return {
    allocations,
    moneyLeft: round(moneyLeft),
    packages: [...packagesById.values()],
    debtCount,
    debtAmount: round(debtAmount),
  }
}

export interface StudentBalance extends BillingResult {
  packageLeft: number
  /** Lessons paid in advance: package units + whole lessons the money covers. */
  prepaidLessons: number
}

/** False when nothing can be counted: neither the student nor any lesson held has a price. */
export function isPriced(balance: StudentBalance, price: number): boolean {
  return price > 0 || [...balance.allocations.values()].some((a) => a.earned > 0)
}

export function studentBalance(
  payments: Payment[],
  occurrences: Occurrence[],
  price: number,
  now: DateTimeStr,
): StudentBalance {
  const charged = occurrences.filter((o) => o.charged && o.start <= now)
  const res = allocate(payments, charged)
  const packageLeft = res.packages.reduce((s, p) => s + p.left, 0)
  const prepaidLessons = packageLeft + (price > 0 ? Math.floor((res.moneyLeft + EPS) / price) : 0)
  return { ...res, packageLeft, prepaidLessons }
}

/** What can still be given back: the unused part of a package, or (without one) the prepaid money. */
export function refundable(balance: BillingResult, packageId: string): number {
  const pkg = balance.packages.find((p) => p.paymentId === packageId && p.left > 0)
  return pkg ? round(pkg.left * pkg.unitPrice) : balance.moneyLeft
}

/** Payment cash effect: positive for money/package, negative for refund. */
export function cashAmount(p: Payment): number {
  return p.kind === 'refund' ? -p.amount : p.amount
}

export function round(n: number): number {
  return Math.round(n * 100) / 100
}
