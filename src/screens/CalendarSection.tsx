import { useEffect, useMemo, useState } from 'react'
import { saveFile } from '../data/backup'
import { eventsKey, syncCalendar, type CalendarAccess, type CalendarSettings } from '../data/googleCalendar'
import { demoCount } from '../data/demo'
import { useData } from '../data/useData'
import { REMINDER_MINUTES, calendarEvents, toIcs } from '../domain/calendar'
import { toast } from '../ui/format'
import { Button, Card, Section, Warning } from '../ui/kit'

export function CalendarSection({ access }: { access?: CalendarAccess }) {
  const { data, now } = useData()
  const [settings, setSettings] = useState<CalendarSettings | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const events = useMemo(() => calendarEvents(data, now), [data, now])
  const enabled = !!settings?.enabled
  const changed = enabled && settings.syncedKey !== eventsKey(events)

  useEffect(() => access?.watch(setSettings), [access])

  const sync = async () => {
    if (!access) return
    setError(null)
    setBusy(true)
    try {
      const token = await access.getToken()
      const calendarId = await syncCalendar(token, settings?.calendarId, events)
      access.save({ enabled: true, calendarId, syncedKey: eventsKey(events) })
      toast('Календар оновлено ✓')
    } catch (e) {
      const code = (e as { code?: string }).code
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setError('Не вдалося оновити календар. Перевірте інтернет і дозвольте доступ у вікні Google.')
      }
    } finally {
      setBusy(false)
    }
  }

  const exportFile = async () => {
    try {
      await saveFile('tutorweek.ics', toIcs(events), 'text/calendar')
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError('Не вдалося зберегти файл.')
    }
  }

  return (
    <Section title="Календар">
      <Card className="space-y-3">
        {demoCount(data) > 0 && <Warning>Тестові заняття в календар не потрапляють — ні в Google, ні у файл.</Warning>}
        {access && (
          <>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Заняття потраплять в окремий календар <b>TutorWeek</b> у вашому Google Calendar з нагадуванням за {REMINDER_MINUTES} хв. Інших ваших подій
              застосунок не бачить.
            </p>
            {changed && !busy && <Warning>Є зміни, яких ще немає в календарі.</Warning>}
            <Button variant="primary" className="w-full" disabled={!settings || busy} onClick={sync}>
              {busy ? 'Оновлюю…' : enabled ? '🔄 Синхронізувати з календарем' : 'Увімкнути Google Calendar'}
            </Button>
            {enabled && (
              <Button variant="ghost" size="sm" className="w-full" disabled={busy} onClick={() => access.save({ ...settings, enabled: false })}>
                Вимкнути (календар у Google залишиться)
              </Button>
            )}
          </>
        )}
        <div className={access ? 'space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800' : 'space-y-2'}>
          <p className="text-xs leading-relaxed text-slate-500">
            Для Apple Calendar, Outlook та інших: файл із заняттями на 8 тижнів уперед. Після змін його треба додати ще раз.
          </p>
          <Button size="sm" className="w-full" disabled={events.length === 0} onClick={exportFile}>
            📅 Зберегти файл .ics
          </Button>
        </div>
        {error && <p className="text-sm text-rose-600">{error}</p>}
      </Card>
    </Section>
  )
}
