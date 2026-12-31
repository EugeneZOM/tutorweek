import { useState } from 'react'
import { backupJson, backupName, saveFile } from '../data/backup'
import type { AppData } from '../domain/types'
import { listLabels, type BrokenRecord } from '../domain/validate'
import { t } from '../i18n'
import { Button } from '../ui/kit'
import { PlugScene } from '../ui/scenes'

/** Shown instead of the app when it cannot work. With `data`, the user can still take a copy of it. */
interface Props {
  text: string
  data?: AppData
  broken?: BrokenRecord[]
  onRepair?: () => void
  onSignOut?: () => void
}

export function Failure({ text, data, broken = [], onRepair, onSignOut }: Props) {
  // repairing takes a second tap; the app's confirm dialog is not on screen here
  const [sure, setSure] = useState(false)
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
      <div className="w-44">
        <PlugScene />
      </div>
      <h1 className="text-2xl font-bold tracking-tight">{t.failure.title}</h1>
      <p className="text-sm leading-relaxed text-muted">{text}</p>
      {data && (
        <Button variant="primary" className="w-full" onClick={() => exportData(data)}>
          {t.failure.exportData}
        </Button>
      )}
      {exportFailed && <p className="text-sm text-rose-700 dark:text-rose-400">{t.failure.exportFailed}</p>}
      {broken.length > 0 && (
        <>
          <p className="text-sm text-muted">{t.failure.broken(listLabels(broken))}</p>
          <Button variant="danger" className="w-full" onClick={() => (sure ? onRepair?.() : setSure(true))}>
            {sure ? t.failure.repairSure : t.failure.repair(broken.length)}
          </Button>
        </>
      )}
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
