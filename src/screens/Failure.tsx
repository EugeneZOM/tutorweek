import { backupJson, backupName, saveFile } from '../data/backup'
import type { AppData } from '../domain/types'
import { t } from '../i18n'
import { Button } from '../ui/kit'

/** Shown instead of the app when it cannot work. With `data`, the user can still take a copy of it. */
export function Failure({ text, data }: { text: string; data?: AppData }) {
  return (
    <div role="alert" className="mx-auto flex min-h-dvh max-w-xs flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-bold tracking-tight">{t.failure.title}</h1>
      <p className="text-sm leading-relaxed text-slate-500 dark:text-slate-400">{text}</p>
      {data && (
        <Button
          variant="primary"
          className="w-full"
          // closing the share window is not an error worth showing here
          onClick={() => void saveFile(backupName('json'), backupJson(data), 'application/json').catch(() => {})}
        >
          {t.failure.exportData}
        </Button>
      )}
      <Button className="w-full" onClick={() => window.location.reload()}>
        {t.failure.reload}
      </Button>
    </div>
  )
}
