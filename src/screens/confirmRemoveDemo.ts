import { t } from '../i18n'
import { isTrialMode, removeDemoData, withoutDemo } from '../data/demo'
import type { Store } from '../data/store'
import { nowStr } from '../domain/dates'
import { chargedBy } from '../domain/studies'
import type { AppData } from '../domain/types'
import { confirmAction, toast } from '../ui/format'
import { chargeNote } from './confirmCharge'

/** Asks, then removes all demo data. `store` must write records as given (rawStore). */
export async function confirmRemoveDemo(store: Store, data: AppData, confirmLabel = t.common.delete) {
  // a demo vacation applies to everyone: without it the real students' lessons on those days are held
  const note = chargeNote(chargedBy(data, withoutDemo(data), nowStr()))
  const ok = await confirmAction({
    title: t.demo.confirmTitle,
    message: [isTrialMode(data) ? t.demo.confirmTrial : t.demo.confirmMixed, note].filter(Boolean).join(' '),
    confirmLabel,
    danger: true,
  })
  if (!ok) return false
  await removeDemoData(store, data)
  toast(t.demo.removed)
  return true
}
