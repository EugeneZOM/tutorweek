import { useEffect, useMemo, useState } from 'react'
import { saveFile } from '../data/backup'
import { eventsKey, syncCalendar, type CalendarAccess, type CalendarSettings } from '../data/googleCalendar'
import { demoCount } from '../data/demo'
import { useData } from '../data/useData'
import { REMINDER_MINUTES, calendarEvents, toIcs } from '../domain/calendar'
import { today } from '../domain/dates'
import { confirmAction, toast } from '../ui/format'
import { Button, Card, Section, Warning } from '../ui/kit'

export function CalendarSection({ access }: { access?: CalendarAccess }) {
  const { data, now } = useData()
  const [settings, setSettings] = useState<CalendarSettings | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // without an account (local mode) the choice lasts while the screen is open
  const [localBreaks, setLocalBreaks] = useState(false)
  const studentBreaks = access ? !!settings?.studentBreaks : localBreaks
  const events = useMemo(() => calendarEvents(data, now, { studentBreaks }), [data, now, studentBreaks])
  const enabled = !!settings?.enabled
  const changed = enabled && settings.syncedKey !== eventsKey(events)

  useEffect(() => access?.watch(setSettings), [access])

  const sync = async () => {
    if (!access) return
    setError(null)
    setBusy(true)
    try {
      const token = await access.getToken()
      const since = settings?.syncedOn
      const calendarId = await syncCalendar(token, settings?.calendarId, calendarEvents(data, now, { since, studentBreaks }), since)
      // the key covers the usual window only: that is what `changed` compares with
      access.save({ ...settings, enabled: true, calendarId, syncedKey: eventsKey(events), syncedOn: today() })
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

  const turnOff = async () => {
    if (!access || !settings) return
    const ok = await confirmAction({
      title: 'Вимкнути синхронізацію?',
      message:
        'Календар «TutorWeek» і заняття в ньому залишаться в Google, але більше не оновлюватимуться. ' +
        'Щоб видалити його: calendar.google.com на комп’ютері → ⚙️ Налаштування → «TutorWeek» → «Вилучити календар» → «Видалити».',
      confirmLabel: 'Вимкнути',
    })
    if (ok) access.save({ ...settings, enabled: false })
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
        <p className="text-xs leading-relaxed text-slate-500">Ваша відпустка потрапляє в календар завжди, подією на весь день.</p>
        <label className="flex items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5 accent-indigo-600"
            checked={studentBreaks}
            disabled={busy || (!!access && !settings)}
            onChange={(e) => (access ? access.save({ ...settings!, studentBreaks: e.target.checked }) : setLocalBreaks(e.target.checked))}
          />
          Показувати також канікули й паузи учнів
        </label>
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
              <Button variant="ghost" size="sm" className="w-full" disabled={busy} onClick={turnOff}>
                Вимкнути синхронізацію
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
