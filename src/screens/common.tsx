import { useState } from 'react'
import { formatDuration, weekdayShort } from '../domain/dates'
import type { Occurrence } from '../domain/occurrences'
import { cx } from '../ui/format'
import { Badge, MoneyInput } from '../ui/kit'

export const DURATIONS = [30, 45, 60, 90, 120]

export function DurationPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [custom, setCustom] = useState(!DURATIONS.includes(value))
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {DURATIONS.map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => {
              setCustom(false)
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
          onClick={() => setCustom(true)}
          className={cx(
            'min-h-10 rounded-full px-3.5 text-sm font-semibold transition-all active:scale-95',
            custom ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
          )}
        >
          Інша
        </button>
      </div>
      {custom && (
        <div className="flex animate-fade-in items-center gap-2">
          <MoneyInput integer value={value ? String(value) : ''} onValue={(v) => onChange(Math.min(600, Number(v)))} className="w-28" autoFocus />
          <span className="text-sm text-slate-500">хвилин</span>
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
            onClick={() => onToggle(d)}
            className={cx(
              'aspect-square rounded-2xl text-sm font-bold transition-all duration-200 active:scale-90',
              on ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
              d >= 6 && !on && 'text-slate-400',
            )}
          >
            {weekdayShort(d)}
          </button>
        )
      })}
    </div>
  )
}

export const STATUS_META = {
  planned: { label: 'Заплановано', tone: 'indigo', bar: 'bg-indigo-500' },
  done: { label: 'Проведено', tone: 'green', bar: 'bg-emerald-500' },
  cancelled: { label: 'Скасовано', tone: 'slate', bar: 'bg-slate-300 dark:bg-slate-600' },
  missed: { label: 'Пропуск', tone: 'amber', bar: 'bg-amber-400' },
  paused: { label: 'Канікули', tone: 'slate', bar: 'bg-sky-300 dark:bg-sky-700' },
} as const

export function StatusBadge({ o }: { o: Occurrence }) {
  const m = STATUS_META[o.effectiveStatus]
  if (o.effectiveStatus === 'missed' && o.charged) return <Badge tone="amber">Пропуск · оплачується</Badge>
  return <Badge tone={m.tone}>{m.label}</Badge>
}
