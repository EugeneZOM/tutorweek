import { useState } from 'react'
import { backupName, saveFile } from '../data/backup'
import type { Store } from '../data/store'
import { t } from '../i18n'
import { confirmAction, toast } from '../ui/format'
import { Button } from '../ui/kit'

/** Lasting problems, shown over the app until dealt with. */
export function Notices({ store, stale, sealed }: { store: Store; stale: boolean; sealed: boolean }) {
  const [unreadable, setUnreadable] = useState(() => store.unreadable?.() ?? null)
  // hiding the warning leaves the data as old as it was: it returns on the next start if still true
  const [staleHidden, setStaleHidden] = useState(false)
  const showStale = stale && !staleHidden
  const [sealedHidden, setSealedHidden] = useState(false)
  const showSealed = sealed && !sealedHidden
  if (!showStale && !showSealed && unreadable === null) return null

  const save = (text: string) =>
    saveFile(backupName('txt', 'unreadable'), text, 'text/plain').then(
      () => {
        store.unreadableSaved?.()
        setUnreadable(null)
      },
      () => {}, // not saved: the notice stays
    )

  const discard = async () => {
    const ok = await confirmAction({
      title: t.key.discardTitle,
      message: t.key.discardText(store.undecryptable?.() ?? 0),
      confirmLabel: t.key.discardConfirm,
      danger: true,
    })
    if (!ok) return
    try {
      await store.discardUndecryptable?.()
      setSealedHidden(true)
    } catch (e) {
      console.error(e)
      toast(t.key.failed, 'error')
    }
  }

  return (
    <div role="alert" className="fixed left-4 right-[calc(1rem+var(--scrollbar-gap))] bottom-24 z-40 mx-auto max-w-sm space-y-2">
      {showStale && (
        <div className="space-y-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900 shadow-xl dark:bg-amber-950 dark:text-amber-100">
          <p>{t.failure.stale}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" variant="primary" onClick={() => window.location.reload()}>
              {t.failure.reload}
            </Button>
            <Button size="sm" onClick={() => setStaleHidden(true)}>
              {t.failure.later}
            </Button>
          </div>
        </div>
      )}
      {showSealed && (
        <div className="space-y-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900 shadow-xl dark:bg-amber-950 dark:text-amber-100">
          <p>{t.key.sealedRecords}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" variant="primary" onClick={() => setSealedHidden(true)}>
              {t.failure.later}
            </Button>
            <Button size="sm" onClick={() => void discard()}>
              {t.key.discard}
            </Button>
          </div>
        </div>
      )}
      {unreadable !== null && (
        <div className="space-y-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900 shadow-xl dark:bg-amber-950 dark:text-amber-100">
          <p>{t.failure.unreadable}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" variant="primary" onClick={() => void save(unreadable)}>
              {t.failure.saveCopy}
            </Button>
            <Button size="sm" onClick={() => setUnreadable(null)}>
              {t.failure.later}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
