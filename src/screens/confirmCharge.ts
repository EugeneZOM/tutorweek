import type { Charged, MoneyChange } from '../domain/studies'
import { t } from '../i18n'
import { confirmAction, fmtMoney, lessonsWord } from '../ui/format'

/** What to tell before a change that bills past lessons or makes held ones dearer; nothing when it does neither. */
export function chargeNote({ count, amount, debt, students, dearer = 0 }: Charged & Partial<MoneyChange>): string | undefined {
  if (count === 0 && dearer === 0) return undefined
  return [
    count > 0 && t.charge.text(lessonsWord(count), fmtMoney(amount)),
    dearer > 0 && t.charge.repriced(fmtMoney(dearer)),
    debt > 0 && (students > 1 ? t.charge.debtAll : t.charge.debt)(fmtMoney(debt)),
  ]
    .filter(Boolean)
    .join(' ')
}

/** True when nothing gets billed, or the tutor agrees to it. */
export async function confirmCharge(charged: Charged): Promise<boolean> {
  const message = chargeNote(charged)
  if (!message) return true
  return confirmAction({ title: t.charge.title, message, confirmLabel: t.charge.confirm, cancelLabel: t.common.back })
}

/** The same for a change of the price list, which only makes lessons already held dearer. */
export async function confirmReprice(change: MoneyChange): Promise<boolean> {
  const message = chargeNote(change)
  if (!message) return true
  return confirmAction({ title: t.charge.repricedTitle, message, confirmLabel: t.charge.repricedConfirm, cancelLabel: t.common.back })
}
