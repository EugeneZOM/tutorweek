import { useState } from 'react'
import { useData } from '../data/useData'
import { newId } from '../data/store'
import type { Subject } from '../domain/types'
import { t } from '../i18n'
import { cx } from '../ui/format'
import { IconCheck, IconPlus } from '../ui/icons'
import { Input } from '../ui/kit'
import { SUBJECT_COLORS, nextColor } from '../ui/subjectColors'

export function SubjectBadge({ subjectId }: { subjectId?: string }) {
  const { data } = useData()
  const s = data.subjects.find((x) => x.id === subjectId)
  if (!s) return null
  return (
    <span className={cx('inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold', SUBJECT_COLORS[s.color].badge)}>
      <span className={cx('h-1.5 w-1.5 shrink-0 rounded-full', SUBJECT_COLORS[s.color].dot)} />
      <span className="truncate">{s.name}</span>
    </span>
  )
}

export function SubjectDot({ subject, className }: { subject?: Subject; className?: string }) {
  return <span className={cx('inline-block h-2.5 w-2.5 shrink-0 rounded-full', subject ? SUBJECT_COLORS[subject.color].dot : 'bg-slate-300 dark:bg-slate-600', className)} />
}

/** Creates a subject (or returns an existing one with the same name). */
function useCreateSubject() {
  const { data, store } = useData()
  return (name: string): string => {
    const trimmed = name.trim()
    const existing = data.subjects.find((s) => s.name.toLowerCase() === trimmed.toLowerCase())
    if (existing) return existing.id
    const subject: Subject = { id: newId(), name: trimmed, color: nextColor(data.subjects) }
    void store.put('subjects', subject)
    return subject.id
  }
}

/**
 * Single-choice subject chips with inline "+ Новий предмет".
 * `value` undefined = no subject.
 */
export function SubjectPicker({ value, onChange }: { value?: string; onChange: (id: string | undefined) => void }) {
  const { data } = useData()
  const create = useCreateSubject()
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const subjects = [...data.subjects].sort((a, b) => a.name.localeCompare(b.name, t.locale))
  const suggestions = t.subjectSuggestions.filter((s) => !data.subjects.some((x) => x.name.toLowerCase() === s.toLowerCase())).slice(0, 4)

  const add = (n: string) => {
    if (!n.trim()) return
    onChange(create(n))
    setName('')
    setAdding(false)
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {subjects.map((s) => {
          const on = value === s.id
          return (
            <button
              key={s.id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? undefined : s.id)}
              className={cx(
                'flex min-h-10 animate-pop items-center gap-2 rounded-full px-3.5 text-sm font-semibold transition-all active:scale-95',
                on ? cx('shadow-md', SUBJECT_COLORS[s.color].chipOn) : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
              )}
            >
              {on ? <IconCheck className="h-4 w-4" strokeWidth={2.6} /> : <SubjectDot subject={s} />}
              {s.name}
            </button>
          )
        })}
        {!adding && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex min-h-10 items-center gap-1.5 rounded-full border-2 border-dashed border-slate-200 px-3.5 text-sm font-semibold text-muted transition active:scale-95 dark:border-slate-700"
          >
            <IconPlus className="h-4 w-4" /> {subjects.length ? t.subjects.newShort : t.subjects.addSubject}
          </button>
        )}
      </div>
      {adding && (
        <div className="animate-fade-up space-y-2 rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/60">
          <div className="flex gap-2">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add(name))}
              placeholder={t.subjects.namePlaceholder}
              autoFocus
              className="bg-white"
            />
            <button
              type="button"
              disabled={!name.trim()}
              onClick={() => add(name)}
              className="min-h-12 shrink-0 rounded-2xl bg-indigo-600 px-4 text-sm font-semibold text-white transition active:scale-95 disabled:bg-indigo-300"
            >
              {t.common.add}
            </button>
          </div>
          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {suggestions.map((s) => (
                <button key={s} type="button" onClick={() => add(s)} className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm transition active:scale-95 dark:bg-slate-700 dark:text-slate-200">
                  + {s}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
