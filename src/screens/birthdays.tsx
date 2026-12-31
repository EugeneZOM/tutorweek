import { useMemo } from 'react'
import { NameLine } from './TrialTag'
import { useData } from '../data/useData'
import { datePart, formatDayMedium } from '../domain/dates'
import { daysUntil, upcomingBirthdays, yearsWord, type BirthdayEvent } from '../domain/people'
import { roleLabel, t } from '../i18n'
import { cx } from '../ui/format'
import { IconChevronRight } from '../ui/icons'
import { Avatar, Card } from '../ui/kit'
import { CakeScene } from '../ui/scenes'

export const BIRTHDAY_LOOKAHEAD_DAYS = 7

function whenBirthday(today: string, date: string) {
  const n = daysUntil(today, date)
  if (n === 0) return t.birthdays.today
  if (n === 1) return t.birthdays.tomorrow
  return t.birthdays.inDays(n)
}

/** Who: "Марія Коваль" or "Олена Іваненко · мама, Петрик Іваненко". */
function birthdayWho(e: BirthdayEvent) {
  if (e.isStudent) return { title: e.name, sub: '' }
  const first = e.studentName.split(/[\s,]+/)[0]
  const role = e.role ? roleLabel(e.role) : t.birthdays.contact
  return { title: `${role} (${first})`, sub: e.name !== e.role ? e.name : '' }
}

/** "нд 15.11" */
function shortDate(d: string) {
  const [, m, day] = d.split('-')
  return `${formatDayMedium(d).split(',')[0]} ${Number(day)}.${m}`
}

/** "Upcoming birthdays" card at the top of the schedule. */
export function BirthdayReminders({ onOpenStudent }: { onOpenStudent: (id: string) => void }) {
  const { data, now } = useData()
  const today = datePart(now)
  const events = useMemo(() => upcomingBirthdays(data, today, BIRTHDAY_LOOKAHEAD_DAYS), [data, today])
  if (events.length === 0) return null
  const hasToday = events.some((e) => e.date === today)

  return (
    <Card className={cx('animate-fade-up p-0! overflow-hidden', hasToday && 'ring-2 ring-pink-300 dark:ring-pink-800')}>
      <div className="flex items-center gap-2 bg-linear-to-r from-pink-50 to-amber-50 px-4 py-2.5 text-sm font-bold text-pink-700 dark:from-pink-950/60 dark:to-amber-950/40 dark:text-pink-300">
        🎂 {hasToday ? t.birthdays.titleToday : t.birthdays.titleSoon}
      </div>
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {events.map((e) => {
          const who = birthdayWho(e)
          return (
            <button key={e.key} onClick={() => onOpenStudent(e.studentId)} className="flex w-full items-center gap-3 px-4 py-3 text-left transition active:bg-slate-50 dark:active:bg-slate-800">
              {e.isStudent ? <Avatar name={e.name} size={36} /> : <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-pink-50 text-lg dark:bg-pink-950">🎁</div>}
              <div className="min-w-0 flex-1">
                <NameLine name={who.title} studentId={e.studentId} className="font-semibold" />
                <div className="text-xs text-muted wrap-anywhere">
                  {t.birthdays.turns(yearsWord(e.age))}
                  {who.sub && `\u00a0· ${who.sub}`}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className={cx('text-sm font-semibold', e.date === today ? 'text-pink-700 dark:text-pink-400' : '')}>{whenBirthday(today, e.date)}</div>
                {e.date !== today && <div className="text-xs text-muted">{shortDate(e.date)}</div>}
              </div>
              <IconChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
            </button>
          )
        })}
      </div>
    </Card>
  )
}

/** Birthday entries inside a day's list. */
export function DayBirthdays({ events, onOpenStudent }: { events: BirthdayEvent[]; onOpenStudent: (id: string) => void }) {
  const { now } = useData()
  if (events.length === 0) return null
  return (
    <div className="space-y-2">
      {events.map((e) => {
        const who = birthdayWho(e)
        return (
          <button
            key={e.key}
            onClick={() => onOpenStudent(e.studentId)}
            className="flex w-full animate-fade-up items-center gap-3 rounded-3xl bg-linear-to-r from-pink-700 to-orange-700 px-4 py-3 text-left text-white shadow-lg shadow-pink-500/20 transition active:scale-[0.98]"
          >
            <span className="-my-1 w-12 shrink-0"><CakeScene lit={e.date === datePart(now)} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[11px] font-semibold tracking-wide text-white uppercase">{t.birthdays.dayLabel(yearsWord(e.age))}</span>
              <NameLine name={who.title} studentId={e.studentId} className="font-semibold" />
              {who.sub && <span className="block truncate text-xs text-white">{who.sub}</span>}
            </span>
            <IconChevronRight className="h-4 w-4 shrink-0 text-white" />
          </button>
        )
      })}
    </div>
  )
}
