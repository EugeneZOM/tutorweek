import { useState } from 'react'
import { deletionProblem, type AccountDeletion, type DeletionProblem } from '../data/accountDeletion'
import { backupJson, backupName, markBackupDone, saveFile } from '../data/backup'
import type { AppData } from '../domain/types'
import { t } from '../i18n'
import { Rich } from '../ui/Rich'
import { Button, Sheet } from '../ui/kit'

export interface DeleteAccount {
  deletion: AccountDeletion
  /** hands over to DeletionScreen, which replaces the app; with a problem it asks what to do about it first */
  start: (problem?: DeletionProblem) => void
}

/** Explains, offers a backup and asks twice. `data` is missing when the app could not be opened. */
export function DeleteAccountSheet({ account, data, onClose }: { account: DeleteAccount; data?: AppData; onClose: () => void }) {
  const [sure, setSure] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async (all: AppData) => {
    setError(null)
    try {
      await saveFile(backupName('json'), backupJson(all), 'application/json')
      markBackupDone()
      setSaved(true)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError(t.common.fileSaveFailed)
    }
  }

  const remove = async () => {
    setError(null)
    setBusy(true)
    try {
      // first of all: Google's window opens only straight from a tap
      await account.deletion.confirm(true)
      account.start()
    } catch (e) {
      const problem = deletionProblem(e)
      if (problem === 'drive') return account.start(problem)
      if (problem === 'failed') console.error(e)
      if (problem !== 'closed') setError(problem === 'failed' ? t.key.failed : t.deletion.problems[problem])
      setBusy(false)
    }
  }

  return (
    <Sheet title={t.deletion.title} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
          <Rich text={t.deletion.what} />
        </p>
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted">
          {t.deletion.stays.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        {data && data.students.length > 0 && (
          <div className="space-y-3 rounded-2xl bg-slate-100 p-4 dark:bg-slate-800">
            <p className="text-sm leading-relaxed">
              <Rich text={t.deletion.backupText} />
            </p>
            <Button variant="primary" className="w-full" disabled={busy} onClick={() => void save(data)}>
              {saved ? t.deletion.backupSaved : t.deletion.backup}
            </Button>
          </div>
        )}
        <Button variant="danger" className="w-full" disabled={busy} onClick={() => (sure ? void remove() : setSure(true))}>
          {busy ? t.key.wait : sure ? t.deletion.sure : t.deletion.confirm}
        </Button>
        {error ? (
          <p role="alert" className="text-center text-sm text-rose-700 dark:text-rose-400">
            {error}
          </p>
        ) : (
          sure && <p className="text-center text-sm text-muted">{t.deletion.google}</p>
        )}
      </div>
    </Sheet>
  )
}
