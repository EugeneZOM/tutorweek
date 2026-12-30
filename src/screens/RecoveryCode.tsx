import { useState } from 'react'
import { saveFile } from '../data/backup'
import { t } from '../i18n'
import { Button } from '../ui/kit'

/** The recovery code with ways to keep it. Messages are in place: the app's toasts may not be on screen. */
export function RecoveryCode({ code, onKept }: { code: string; onKept?: () => void }) {
  const [done, setDone] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  const run = async (action: () => Promise<void>, message: string) => {
    setFailed(false)
    try {
      await action()
      setDone(message)
      onKept?.()
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setFailed(true)
    }
  }

  return (
    <div className="space-y-3">
      <p className="rounded-2xl bg-slate-100 p-4 text-center font-mono text-lg leading-relaxed font-semibold tracking-wide select-all dark:bg-slate-800">
        {/* may wrap between the groups only */}
        {code.split('-').map((group, i, all) => (
          <span key={i} className="inline-block">
            {group}
            {i < all.length - 1 && '-'}
          </span>
        ))}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Button onClick={() => void run(() => navigator.clipboard.writeText(code), t.key.copied)}>{t.key.copy}</Button>
        <Button onClick={() => void run(() => saveFile('tutorweek-spare-key.txt', t.key.file(code), 'text/plain'), t.key.fileSaved)}>{t.key.toFile}</Button>
      </div>
      <p role="status" className="text-center text-sm text-emerald-700 empty:hidden dark:text-emerald-400">
        {!failed && done}
      </p>
      {failed && (
        <p role="alert" className="text-center text-sm text-rose-700 dark:text-rose-400">
          {t.key.copyFailed}
        </p>
      )}
    </div>
  )
}
