import { isTrialMode, removeDemoData } from '../data/demo'
import type { Store } from '../data/store'
import type { AppData } from '../domain/types'
import { confirmAction, toast } from '../ui/format'

/** Asks, then removes all demo data. `store` must write records as given (rawStore). */
export async function confirmRemoveDemo(store: Store, data: AppData, confirmLabel = 'Видалити') {
  const ok = await confirmAction({
    title: 'Видалити тестові дані?',
    message: isTrialMode(data)
      ? 'Зникнуть усі вигадані й пробні учні з їхніми заняттями та оплатами. Ви почнете з чистого списку учнів.'
      : 'Зникнуть лише записи з позначкою «тест»: вигадані й пробні учні, їхні заняття та оплати. Ваші справжні учні залишаться.',
    confirmLabel,
    danger: true,
  })
  if (!ok) return false
  await removeDemoData(store, data)
  toast('Тестові дані видалено')
  return true
}
