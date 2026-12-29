import { useState } from 'react'
import { backupJson, backupName, saveFile } from '../data/backup'
import type { AppData } from '../domain/types'
import { t } from '../i18n'
import { Button } from '../ui/kit'

/** Shown instead of the app when it cannot work. With `data`, the user can still take a copy of it. */
export function Failure({ text, data, onSignOut }: { text: string; data?: AppData; onSignOut?: () => void }) {
  // the app's toasts are not on screen here, so a failed export is told in place
  const [exportFailed, setExportFailed] = useState(false)
  const exportData = (all: AppData) => {
    setExportFailed(false)
    saveFile(backupName('json'), backupJson(all), 'application/json').catch((e: Error) => {
      // closing the share window is not a failure
      if (e.name !== 'AbortError') setExportFailed(true)
    })
  }
  return (
    <div role="alert" className="mx-auto flex min-h-dvh max-w-xs flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-bold tracking-tight">{t.failure.title}</h1>
      <p className="text-sm leading-relaxed text-slate-500 dark:text-slate-400">{text}</p>
      {data && (
        <Button variant="primary" className="w-full" onClick={() => exportData(data)}>
          {t.failure.exportData}
        </Button>
      )}
      {exportFailed && <p className="text-sm text-rose-600">{t.failure.exportFailed}</p>}
      <Button className="w-full" onClick={() => window.location.reload()}>
        {t.failure.reload}
      </Button>
      {onSignOut && (
        <Button className="w-full" onClick={onSignOut}>
          {t.settings.signOut}
        </Button>
      )}
    </div>
  )
}
