import { Button, Warning } from '../ui/kit'
import type { CalendarSync } from './useCalendarSync'

/** Shown on the schedule when the calendar is behind and only a tap can update it. */
export function CalendarReminder({ calendar }: { calendar: CalendarSync }) {
  const { needsTap, busy, error, sync } = calendar
  if (!needsTap && !busy) return null
  return (
    <div className="mb-4">
      <Warning>
        <div className="flex items-center gap-3">
          <span className="min-w-0 flex-1">📅 {error ?? 'Google Calendar не оновлений'}</span>
          <Button size="sm" disabled={busy} onClick={() => void sync()}>
            {busy ? 'Оновлюю…' : 'Синхронізувати'}
          </Button>
        </div>
      </Warning>
    </div>
  )
}
