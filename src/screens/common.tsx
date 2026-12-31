import { STATUS_META } from './statusMeta'
import { useState } from 'react'
import { formatDuration, weekdayShort } from '../domain/dates'
import type { Occurrence } from '../domain/occurrences'
import { t } from '../i18n'
import { cx } from '../ui/format'
import { Badge, MoneyInput } from '../ui/kit'

const DURATIONS = [30, 45, 60, 90, 120]

export function DurationPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  /** the user asked for another length; the keyboard opens only then */
  const [other, setOther] = useState(false)
  const custom = other || !DURATIONS.includes(value)
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {DURATIONS.map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={!custom && value === d}
            onClick={() => {
              setOther(false)
              onChange(d)
            }}
            className={cx(
              'min-h-10 rounded-full px-3.5 text-sm font-semibold transition-all active:scale-95',
              !custom && value === d ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
            )}
          >
            {formatDuration(d)}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={custom}
          onClick={() => setOther(true)}
          className={cx(
            'min-h-10 rounded-full px-3.5 text-sm font-semibold transition-all active:scale-95',
            custom ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
          )}
        >
          {t.picker.other}
        </button>
      </div>
      {custom && (
        <div className="flex animate-fade-in items-center gap-2">
          <MoneyInput integer value={value ? String(value) : ''} onValue={(v) => onChange(Math.min(600, Number(v)))} className="w-28" autoFocus={other} aria-label={t.common.duration} />
          <span className="text-sm text-muted">{t.picker.minutesUnit}</span>
        </div>
      )}
    </div>
  )
}

export function WeekdayPicker({ selected, onToggle }: { selected: number[]; onToggle: (d: number) => void }) {
  return (
    <div className="grid grid-cols-7 gap-1.5">
      {[1, 2, 3, 4, 5, 6, 7].map((d) => {
        const on = selected.includes(d)
        return (
          <button
            key={d}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(d)}
            className={cx(
              'aspect-square rounded-2xl text-sm font-bold transition-all duration-200 active:scale-90',
              on && 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30',
              !on && 'bg-slate-100 dark:bg-slate-800',
              !on && (d >= 6 ? 'text-muted' : 'text-slate-800 dark:text-slate-100'),
            )}
          >
            {weekdayShort(d)}
          </button>
        )
      })}
    </div>
  )
}

export function StatusBadge({ o }: { o: Occurrence }) {
  const m = STATUS_META[o.effectiveStatus]
  if (o.effectiveStatus === 'missed' && o.charged) return <Badge tone="amber">{t.paidMiss}</Badge>
  return <Badge tone={m.tone}>{t.status[o.effectiveStatus]}</Badge>
}
