import { t } from '../i18n'
import { Rich } from '../ui/Rich'
import { confirmAction } from '../ui/format'
import { saveFile } from '../data/backup'
import { REMINDER_CHOICES, toIcs } from '../domain/calendar'
import { Button, Card, Section, Segmented, Warning } from '../ui/kit'
import { demoCount } from '../data/demo'
import { useData } from '../data/useData'
import type { CalendarSync } from './useCalendarSync'

export function CalendarSection({ calendar }: { calendar: CalendarSync }) {
  const { access, settings, events, busy, error, setError, enabled, changed, options, setOptions, sync } = calendar
  const locked = busy || (!!access && !settings)

  const { data } = useData()

  const turnOff = async () => {
    if (!access || !settings) return
    const ok = await confirmAction({
      title: t.calendar.offTitle,
      message: t.calendar.offText,
      confirmLabel: t.calendar.off,
    })
    if (ok) access.save({ ...settings, enabled: false })
  }

  const exportFile = async () => {
    try {
      await saveFile('tutorweek.ics', toIcs(events), 'text/calendar')
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError(t.common.fileSaveFailed)
    }
  }

  return (
    <Section title={t.calendar.title}>
      <Card className="space-y-3">
        <p className="text-xs leading-relaxed text-muted">{t.calendar.vacationAlways}</p>
        <div className="space-y-1.5">
          <div className="text-[13px] font-semibold text-slate-600 dark:text-slate-300">{t.calendar.reminder}</div>
          <Segmented
            value={String(options.reminder)}
            onChange={(v) => !locked && setOptions({ reminder: Number(v) })}
            options={REMINDER_CHOICES.map((m) => ({ value: String(m), label: m ? t.dates.minutes(m) : t.calendar.noReminder }))}
          />
        </div>
        {(
          [
            ['studentBreaks', t.calendar.studentBreaks],
            ['hideNames', t.calendar.hideNames],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              className="h-5 w-5 accent-indigo-600"
              checked={options[key]}
              disabled={locked}
              onChange={(e) => setOptions({ [key]: e.target.checked })}
            />
            {label}
          </label>
        ))}
        {demoCount(data) > 0 && <Warning>{t.calendar.noDemo}</Warning>}
        {access && (
          <>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              <Rich text={t.calendar.explain} />
            </p>
            {changed && !busy && <Warning>{t.calendar.changed}</Warning>}
            <Button variant="primary" className="w-full" disabled={!settings || busy} onClick={() => void sync()}>
              {busy ? t.calendar.updating : enabled ? t.calendar.syncNow : t.calendar.enable}
            </Button>
            {enabled && (
              <Button variant="ghost" size="sm" className="w-full" disabled={busy} onClick={turnOff}>
                {t.calendar.disable}
              </Button>
            )}
          </>
        )}
        <div className={access ? 'space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800' : 'space-y-2'}>
          <p className="text-xs leading-relaxed text-muted">
            {t.calendar.fileText}
          </p>
          <Button size="sm" className="w-full" disabled={events.length === 0} onClick={exportFile}>
            {t.calendar.saveFile}
          </Button>
        </div>
        {error && <p className="text-sm text-rose-700 dark:text-rose-400">{error}</p>}
      </Card>
    </Section>
  )
}
