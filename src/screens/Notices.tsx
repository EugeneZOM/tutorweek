import { useState } from 'react'
import { backupName, saveFile } from '../data/backup'
import type { LostChange } from '../data/lostChanges'
import type { Store } from '../data/store'
import type { AppData } from '../domain/types'
import { t } from '../i18n'
import { confirmAction, toast } from '../ui/format'
import { Button } from '../ui/kit'
import { lostChangeText } from './lostChangeText'

const LOST_SHOWN = 5

/** Lasting problems, shown over the app until dealt with. */
export function Notices({
  store,
  data,
  stale,
  sealed,
  lost,
  onLostRead,
}: {
  store: Store
  data: AppData
  stale: boolean
  sealed: boolean
  lost: LostChange[]
  onLostRead: () => void
}) {
  const [unreadable, setUnreadable] = useState(() => store.unreadable?.() ?? null)
  // hiding the warning leaves the data as old as it was: it returns on the next start if still true
  const [staleHidden, setStaleHidden] = useState(false)
  const showStale = stale && !staleHidden
  const [sealedHidden, setSealedHidden] = useState(false)
  const showSealed = sealed && !sealedHidden
  if (!showStale && !showSealed && unreadable === null && lost.length === 0) return null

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
      {lost.length > 0 && (
        <div className="space-y-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900 shadow-xl dark:bg-amber-950 dark:text-amber-100">
          <p className="font-semibold">{t.conflicts.title}</p>
          <ul className="max-h-48 space-y-1 overflow-y-auto wrap-anywhere">
            {lost.slice(0, LOST_SHOWN).map((change, i) => (
              <li key={i}>{lostChangeText(change, data)}</li>
            ))}
            {lost.length > LOST_SHOWN && <li>{t.conflicts.more(lost.length - LOST_SHOWN)}</li>}
          </ul>
          <Button size="sm" variant="primary" className="w-full" onClick={onLostRead}>
            {t.conflicts.ok}
          </Button>
        </div>
      )}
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
