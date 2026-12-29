import { confirmAction } from '../ui/format'
import { saveFile } from '../data/backup'
import { REMINDER_MINUTES, toIcs } from '../domain/calendar'
import { Button, Card, Section, Warning } from '../ui/kit'
import { demoCount } from '../data/demo'
import { useData } from '../data/useData'
import type { CalendarSync } from './useCalendarSync'

export function CalendarSection({ calendar }: { calendar: CalendarSync }) {
  const { access, settings, events, busy, error, setError, enabled, changed, studentBreaks, setStudentBreaks, sync } = calendar

  const { data } = useData()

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
            onChange={(e) => setStudentBreaks(e.target.checked)}
          />
          Показувати також канікули й паузи учнів
        </label>
        {demoCount(data) > 0 && <Warning>Тестові заняття в календар не потрапляють — ні в Google, ні у файл.</Warning>}
        {access && (
          <>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Заняття потраплять в окремий календар <b>TutorWeek</b> у вашому Google Calendar з нагадуванням за {REMINDER_MINUTES} хв. Інших ваших подій
              застосунок не бачить. Близько години після синхронізації зміни відправляються самі.
            </p>
            {changed && !busy && <Warning>Є зміни, яких ще немає в календарі.</Warning>}
            <Button variant="primary" className="w-full" disabled={!settings || busy} onClick={() => void sync()}>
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
