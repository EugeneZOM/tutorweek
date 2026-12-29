import { t } from '../i18n'
import { isTrialMode, removeDemoData } from '../data/demo'
import type { Store } from '../data/store'
import type { AppData } from '../domain/types'
import { confirmAction, toast } from '../ui/format'

/** Asks, then removes all demo data. `store` must write records as given (rawStore). */
export async function confirmRemoveDemo(store: Store, data: AppData, confirmLabel = t.common.delete) {
  const ok = await confirmAction({
    title: t.demo.confirmTitle,
    message: isTrialMode(data) ? t.demo.confirmTrial : t.demo.confirmMixed,
    confirmLabel,
    danger: true,
  })
  if (!ok) return false
  await removeDemoData(store, data)
  toast(t.demo.removed)
  return true
}
