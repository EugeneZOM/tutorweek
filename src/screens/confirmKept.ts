import { t } from '../i18n'
import { confirmAction } from '../ui/format'

/** Asks again when the key was neither copied nor saved to a file: it is easy to tap past it. */
export async function confirmKept(kept: boolean) {
  return kept || confirmAction({ title: t.key.notKeptTitle, message: t.key.notKeptText, confirmLabel: t.key.keptYes, cancelLabel: t.key.keptNo })
}
