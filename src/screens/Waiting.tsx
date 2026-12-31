import { useEffect, useState, type ReactNode } from 'react'
import { t } from '../i18n'

const LONG_MS = 12_000

/** Full screen for work that must not be interrupted: a moving ring or a picture, and a word of comfort if it takes long. */
export function Waiting({ title, text, scene }: { title: string; text: string; scene?: ReactNode }) {
  const [long, setLong] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setLong(true), LONG_MS)
    return () => clearTimeout(timer)
  }, [])
  return (
    <div className="mx-auto flex min-h-dvh max-w-sm animate-fade-in flex-col items-center gap-6 px-5 pt-[max(2rem,20dvh)] pb-8 text-center">
      {scene && <div className="w-52">{scene}</div>}
      {!scene && (
        <div className="relative flex h-28 w-28 items-center justify-center" aria-hidden="true">
          <svg viewBox="0 0 112 112" fill="none" strokeWidth={5} strokeLinecap="round" className="absolute inset-0 animate-spin [animation-duration:1.4s]">
            <circle cx="56" cy="56" r="52" className="stroke-slate-200 dark:stroke-slate-800" />
            <circle cx="56" cy="56" r="52" pathLength={100} strokeDasharray="28 72" className="stroke-indigo-600 dark:stroke-indigo-400" />
          </svg>
          <img src="/icon-192.png" alt="" className="h-16 w-16 animate-pulse rounded-[18px]" />
        </div>
      )}
      <div className="space-y-2" role="status">
        <h1 className="text-2xl font-bold tracking-tight text-balance">{title}</h1>
        <p className="text-[15px] leading-relaxed text-pretty text-slate-600 dark:text-slate-300">{text}</p>
        {long && <p className="animate-fade-in text-sm text-pretty text-muted">{t.key.stillWorking}</p>}
      </div>
    </div>
  )
}
