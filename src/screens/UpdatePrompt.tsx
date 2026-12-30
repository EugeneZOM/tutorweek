import { useEffect, useState } from 'react'
import { t } from '../i18n'
import { toast } from '../ui/format'
import { applyUpdate, consumeJustUpdated, isUpdateReady, onUpdateReady } from '../ui/pwa'

/** Card above the tab bar: "a new version is ready — update". */
export function UpdatePrompt() {
  const [ready, setReady] = useState(isUpdateReady)
  const [busy, setBusy] = useState(false)
  const [hidden, setHidden] = useState(false)

  useEffect(() => onUpdateReady(() => setReady(isUpdateReady())), [])
  useEffect(() => {
    if (consumeJustUpdated()) toast(t.update.updated)
  }, [])

  if (!ready || hidden) return null
  return (
    <div className="pointer-events-none fixed left-0 right-(--scrollbar-gap) bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4">
      <div className="pointer-events-auto flex w-full max-w-md animate-toast-in items-center gap-3 rounded-3xl bg-slate-900/95 p-3 pl-4 text-white shadow-2xl backdrop-blur dark:bg-white/95 dark:text-slate-900">
        <span className="text-2xl">✨</span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">{t.update.available}</div>
          <div className="text-xs opacity-70">{t.update.takes}</div>
        </div>
        <button onClick={() => setHidden(true)} className="px-2 text-xs font-medium opacity-70" aria-label={t.update.later}>
          {t.update.later}
        </button>
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            await applyUpdate()
          }}
          className="min-h-10 rounded-2xl bg-indigo-600 px-4 text-sm font-semibold text-white transition active:scale-95 disabled:opacity-60"
        >
          {busy ? t.update.updating : t.update.update}
        </button>
      </div>
    </div>
  )
}
