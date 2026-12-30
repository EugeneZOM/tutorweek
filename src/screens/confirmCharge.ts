import type { Charged } from '../domain/studies'
import { t } from '../i18n'
import { confirmAction, fmtMoney, lessonsWord } from '../ui/format'

/** What to tell before a change that bills past lessons; nothing when it bills none. */
export function chargeNote({ count, amount, debt, students }: Charged): string | undefined {
  if (count === 0) return undefined
  const text = t.charge.text(lessonsWord(count), fmtMoney(amount))
  return debt > 0 ? `${text} ${(students > 1 ? t.charge.debtAll : t.charge.debt)(fmtMoney(debt))}` : text
}

/** True when nothing gets billed, or the tutor agrees to it. */
export async function confirmCharge(charged: Charged): Promise<boolean> {
  const message = chargeNote(charged)
  if (!message) return true
  return confirmAction({ title: t.charge.title, message, confirmLabel: t.charge.confirm, cancelLabel: t.common.back })
}

/** The same for a change that makes lessons already held cost more. */
export async function confirmReprice({ amount, debt }: { amount: number; debt: number }): Promise<boolean> {
  if (amount === 0) return true
  const text = t.charge.repriced(fmtMoney(amount))
  const message = debt > 0 ? `${text} ${t.charge.debt(fmtMoney(debt))}` : text
  return confirmAction({ title: t.charge.repricedTitle, message, confirmLabel: t.charge.repricedConfirm, cancelLabel: t.common.back })
}
