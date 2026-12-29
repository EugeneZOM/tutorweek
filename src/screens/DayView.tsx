import { STATUS_META } from './statusMeta'
import { TrialTag } from './TrialTag'
import { breakEmoji } from '../domain/breakEmoji'
import { useMemo, useState } from 'react'
import { useData } from '../data/useData'
import {
  addDays,
  datePart,
  formatDayLong,
  formatDuration,
  formatRange,
  monthYear,
  parseDate,
  relativeDay,
  startOfWeek,
  timePart,
  today,
  weekdayShort,
} from '../domain/dates'
import { getOccurrences, lessonSpan, type Occurrence } from '../domain/occurrences'
import { cx, fmtMoney, greeting, lessonsWord, toast } from '../ui/format'
import { IconCalendar, IconChevronLeft, IconChevronRight, IconPlus, IconSparkles, IconUsers, IconWallet } from '../ui/icons'
import { addDemoData, isEmpty } from '../data/demo'
import { Avatar, Badge, Button, Card, Empty } from '../ui/kit'
import { StatusBadge } from './common'
import { LessonSheet, NewLessonSheet } from './LessonSheet'
import { SubjectBadge } from './subjects'
import { NextLessonCard } from './NextLessonCard'
import { BirthdayReminders, DayBirthdays } from './birthdays'
import { birthdaysBetween } from '../domain/people'

/** "пт 13.11" */
function shortDay(d: string) {
  const dt = parseDate(d)
  return `${weekdayShort(((dt.getDay() + 6) % 7) + 1).toLowerCase()} ${dt.getDate()}.${String(dt.getMonth() + 1).padStart(2, '0')}`
}

export function DayView({
  date,
  setDate,
  onAddStudent,
  onOpenStudent,
}: {
  /** selected day — kept by the app shell so it survives switching tabs */
  date: string
  setDate: (d: string) => void
  onAddStudent: () => void
  onOpenStudent: (id: string) => void
}) {
  const { data, ledger, now } = useData()
  const todayDate = datePart(now)
  const [dir, setDir] = useState<'left' | 'right' | null>(null)
  const [selected, setSelected] = useState<Occurrence | null>(null)
  const [creating, setCreating] = useState(false)
  const [weekAnim, setWeekAnim] = useState<'left' | 'right' | null>(null)

  const weekStart = startOfWeek(date)
  const week = useMemo(() => getOccurrences(data, weekStart, addDays(weekStart, 6), now), [data, weekStart, now])
  const weekBirthdays = useMemo(() => birthdaysBetween(data, weekStart, addDays(weekStart, 6)), [data, weekStart])
  const dayLessons = week.filter((o) => datePart(o.start) === date)
  // lessons planned for this day by the schedule but moved to another day
  const movedAway = useMemo(() => {
    const result: Occurrence[] = []
    for (const l of data.lessons) {
      if (!l.plannedStart || datePart(l.plannedStart) !== date || datePart(l.start) === date) continue
      const d = datePart(l.start)
      const o = getOccurrences(data, d, d, now).find((x) => x.id === l.id)
      if (o) result.push(o)
    }
    return result.sort((a, b) => a.plannedStart!.localeCompare(b.plannedStart!))
  }, [data, date, now])
  const students = new Map(data.students.map((s) => [s.id, s]))
  // first lesson of every student, last one of those who finished studying
  const spans = useMemo(() => {
    const m = new Map<string, { first?: string; last?: string }>()
    for (const sl of ledger.byStudent.values()) {
      const sp = lessonSpan(sl.occurrences)
      m.set(sl.student.id, { first: sp.first?.id, last: sl.student.endedAt ? sp.last?.id : undefined })
    }
    return m
  }, [ledger])

  const go = (next: string) => {
    const d = next > date ? 'right' : 'left'
    setDir(d)
    setWeekAnim(startOfWeek(next) !== weekStart ? d : null)
    setDate(next)
  }

  if (data.students.length === 0) return <Welcome onAddStudent={onAddStudent} />

  const isActive = (o: Occurrence) => o.effectiveStatus === 'planned' || o.effectiveStatus === 'done'
  const active = dayLessons.filter(isActive)
  const vacation = data.breaks.find((b) => !b.studentId && b.from <= date && date <= b.to)
  const breaksById = new Map(data.breaks.map((b) => [b.id, b]))
  const dayTotal = active.reduce((s, o) => s + o.price, 0)
  const selectedIdx = (parseDate(date).getDay() + 6) % 7
  const rel = relativeDay(date, todayDate)

  return (
    <div className="space-y-5">
      <header className="animate-fade-up px-1">
        <div className="text-sm font-medium text-slate-500 dark:text-slate-400">{greeting(Number(now.slice(11, 13)))} 👋</div>
        <h1 className="text-[28px] leading-tight font-bold tracking-tight">Розклад</h1>
      </header>

      <NextLessonCard onOpen={setSelected} onGoTo={go} />
      <BirthdayReminders onOpenStudent={onOpenStudent} />

      <Card className="p-3!">
        <div className="mb-2 flex items-center justify-between px-1">
          <button className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 transition active:scale-90 active:bg-slate-100 dark:active:bg-slate-800" onClick={() => go(addDays(date, -7))} aria-label="Попередній тиждень">
            <IconChevronLeft className="h-5 w-5" />
          </button>
          <div className="flex flex-col items-center">
            <span className="text-sm font-semibold">{monthYear(date)}</span>
            {date !== todayDate && (
              <button
                key={date}
                className="mt-0.5 animate-pop rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-600 transition active:scale-95 dark:bg-indigo-950 dark:text-indigo-300"
                onClick={() => go(todayDate)}
              >
                ↩ До сьогодні
              </button>
            )}
          </div>
          <button className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 transition active:scale-90 active:bg-slate-100 dark:active:bg-slate-800" onClick={() => go(addDays(date, 7))} aria-label="Наступний тиждень">
            <IconChevronRight className="h-5 w-5" />
          </button>
        </div>
        <div
          key={weekStart}
          className={cx('relative grid grid-cols-7', weekAnim === 'right' && 'animate-slide-from-right', weekAnim === 'left' && 'animate-slide-from-left')}
        >
          <div
            className="absolute inset-y-0 left-0 w-[calc(100%/7)] p-0.5 transition-transform duration-300 ease-(--ease-spring)"
            style={{ transform: `translateX(${selectedIdx * 100}%)` }}
          >
            <div className="h-full rounded-2xl bg-linear-to-b from-indigo-500 to-violet-600 shadow-md shadow-indigo-500/30" />
          </div>
          {Array.from({ length: 7 }, (_, i) => {
            const d = addDays(weekStart, i)
            const count = week.filter((o) => datePart(o.start) === d && (o.effectiveStatus === 'planned' || o.effectiveStatus === 'done')).length
            const isSel = d === date
            return (
              <button
                key={d}
                onClick={() => go(d)}
                className={cx('relative z-10 flex flex-col items-center rounded-2xl py-2 transition-colors', isSel ? 'text-white' : d === todayDate ? 'text-indigo-600 dark:text-indigo-400' : '')}
              >
                {weekBirthdays.some((e) => e.date === d) && <span className="absolute -top-1 right-0.5 animate-pop text-[13px]">🎂</span>}
                <span className={cx('text-[11px] font-semibold', isSel ? 'opacity-80' : 'text-slate-400')}>{weekdayShort(i + 1)}</span>
                <span className="text-[17px] font-bold">{parseDate(d).getDate()}</span>
                <span className="mt-0.5 flex h-1.5 gap-0.5">
                  {Array.from({ length: Math.min(count, 5) }, (_, k) => (
                    <span key={k} className={cx('h-1 w-1 rounded-full', isSel ? 'bg-white/90' : 'bg-indigo-400')} />
                  ))}
                </span>
              </button>
            )
          })}
        </div>
      </Card>

      <div key={date} className={cx(dir === 'right' ? 'animate-slide-from-right' : dir === 'left' ? 'animate-slide-from-left' : 'animate-fade-up', 'space-y-3')}>
        <div className="flex items-end justify-between px-1">
          <div>
            <h2 className="text-xl font-bold tracking-tight">{rel ?? formatDayLong(date).replace(/^./, (c) => c.toUpperCase())}</h2>
            {rel && <div className="text-sm text-slate-500 first-letter:uppercase dark:text-slate-400">{formatDayLong(date)}</div>}
          </div>
          {active.length > 0 && (
            <div className="text-right text-sm">
              <div className="font-semibold">{lessonsWord(active.length)}</div>
              <div className="text-slate-500 dark:text-slate-400">на {fmtMoney(dayTotal)}</div>
            </div>
          )}
        </div>


        <DayBirthdays events={weekBirthdays.filter((e) => e.date === date)} onOpenStudent={onOpenStudent} />

        {vacation && (
          <div className="flex animate-fade-up items-center gap-3 rounded-3xl bg-linear-to-br from-sky-400 to-cyan-500 p-4 text-white shadow-lg shadow-sky-500/25">
            <span className="text-3xl">{breakEmoji(vacation.reason)}</span>
            <div className="min-w-0 flex-1">
              <div className="font-semibold">У вас {(vacation.reason ?? 'відпустка').toLowerCase()}</div>
              <div className="text-sm text-white/85">{formatRange(vacation.from, vacation.to)} · занять за розкладом немає</div>
            </div>
          </div>
        )}

        {dayLessons.length === 0 && movedAway.length === 0 ? (
          <Empty icon={<IconCalendar className="h-6 w-6" />} title="Занять немає">
            {date === todayDate ? 'Сьогодні вільний день.' : 'На цей день нічого не заплановано.'}
          </Empty>
        ) : (
          <div className="space-y-2.5">
            {dayLessons.map((o, i) => {
              const student = students.get(o.studentId)
              if (o.effectiveStatus === 'paused') {
                const b = o.breakId ? breaksById.get(o.breakId) : undefined
                return (
                  <button
                    key={o.id}
                    style={{ animationDelay: `${Math.min(i, 10) * 45}ms` }}
                    onClick={() => setSelected(o)}
                    className="flex w-full animate-fade-up items-center gap-3 rounded-3xl border-2 border-dashed border-slate-200 px-4 py-3 text-left transition active:scale-[0.98] dark:border-slate-800"
                  >
                    <span className="w-14 shrink-0 text-sm font-semibold text-slate-400 tabular-nums line-through">{timePart(o.start)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-500">{student?.name} <TrialTag studentId={o.studentId} /></span>
                      <span className="text-xs text-slate-400">
                        {breakEmoji(b?.reason)} {b?.studentId ? b?.reason ?? 'Пауза' : 'Ваша відпустка'}
                        {b && ` до ${formatRange(b.to, b.to)}`}
                      </span>
                    </span>
                    <IconChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
                  </button>
                )
              }
              const unpaid = ledger.byStudent.get(o.studentId)?.balance.allocations.get(o.id)?.unpaid ?? 0
              const off = o.status === 'cancelled' || o.status === 'missed'
              return (
                <Card key={o.id} delay={i} onClick={() => setSelected(o)} className="relative overflow-hidden">
                  <span className={cx('absolute inset-y-3 left-0 w-1 rounded-r-full', STATUS_META[o.effectiveStatus].bar)} />
                  <div className={cx('flex items-center gap-3 pl-1', off && 'opacity-55')}>
                    <div className="w-14 shrink-0">
                      <div className={cx('text-lg leading-tight font-bold tabular-nums', off && 'line-through')}>{timePart(o.start)}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{formatDuration(o.duration)}</div>
                    </div>
                    {student && <Avatar name={student.name} size={38} />}
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{student?.name ?? '—'} <TrialTag studentId={o.studentId} /></div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <SubjectBadge subjectId={o.subjectId} />
                        <StatusBadge o={o} />
                        {spans.get(o.studentId)?.first === o.id && <Badge tone="green">🌱 перше заняття</Badge>}
                        {spans.get(o.studentId)?.last === o.id && <Badge>👋 останнє заняття</Badge>}
                        {o.moved && o.plannedStart && (
                          <Badge tone="amber">
                            перенесено з{' '}
                            {datePart(o.plannedStart) === datePart(o.start) ? timePart(o.plannedStart) : shortDay(datePart(o.plannedStart))}
                          </Badge>
                        )}
                        {unpaid > 0 && <Badge tone="red">не оплачено</Badge>}
                        {!o.scheduleId && <Badge>додаткове</Badge>}
                      </div>
                      {o.note && <div className="mt-1 truncate text-xs text-slate-500">{o.note}</div>}
                    </div>
                    <IconChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
                  </div>
                </Card>
              )
            })}
          </div>
        )}

        {movedAway.map((o) => (
          <button
            key={o.id}
            onClick={() => setSelected(o)}
            className="flex w-full animate-fade-up items-center gap-3 rounded-3xl border-2 border-dashed border-amber-200 px-4 py-3 text-left transition active:scale-[0.98] dark:border-amber-900"
          >
            <span className="w-14 shrink-0 text-sm font-semibold text-slate-400 tabular-nums line-through">{timePart(o.plannedStart!)}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-slate-500">{students.get(o.studentId)?.name} <TrialTag studentId={o.studentId} /></span>
              <span className="text-xs text-amber-700 dark:text-amber-400">
                ↪ перенесено на {shortDay(datePart(o.start))}, {timePart(o.start)}
                {(o.effectiveStatus === 'missed' || o.effectiveStatus === 'cancelled') && ` · ${STATUS_META[o.effectiveStatus].label.toLowerCase()}`}
              </span>
            </span>
            <IconChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
          </button>
        ))}
      </div>

      <Button className="w-full" onClick={() => setCreating(true)}>
        <IconPlus className="h-5 w-5" /> Додати заняття поза розкладом
      </Button>

      {selected && <LessonSheet occurrence={selected} onClose={() => setSelected(null)} />}
      {creating && <NewLessonSheet date={date} onClose={() => setCreating(false)} />}
    </div>
  )
}

function Welcome({ onAddStudent }: { onAddStudent: () => void }) {
  const { data, store } = useData()
  const steps = [
    { icon: <IconUsers className="h-5 w-5" />, title: 'Додайте учнів', text: 'Ім’я, ціну заняття і в які дні ви займаєтесь.' },
    { icon: <IconCalendar className="h-5 w-5" />, title: 'Розклад складеться сам', text: 'Заняття щотижня з’являються автоматично. Перенести чи скасувати — в один дотик.' },
    { icon: <IconWallet className="h-5 w-5" />, title: 'Записуйте оплати', text: 'Застосунок порахує, хто скільки винен і скільки ви заробили.' },
  ]
  return (
    <div className="space-y-5 pt-4">
      <div className="animate-fade-up rounded-[32px] bg-linear-to-br from-indigo-500 via-violet-500 to-fuchsia-500 p-6 text-white shadow-xl shadow-indigo-500/30">
        <div className="text-4xl">👋</div>
        <h1 className="mt-3 text-[28px] leading-tight font-bold tracking-tight">Вітаємо!</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-white/90">
          Тут зручно вести розклад занять, оплати учнів і бачити свій заробіток.
        </p>
      </div>
      <div className="space-y-2.5">
        {steps.map((s, i) => (
          <Card key={s.title} delay={i + 1} className="flex gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300">
              {s.icon}
            </div>
            <div>
              <div className="font-semibold">
                <span className="text-indigo-500">{i + 1}.</span> {s.title}
              </div>
              <div className="mt-0.5 text-sm leading-snug text-slate-500 dark:text-slate-400">{s.text}</div>
            </div>
          </Card>
        ))}
      </div>
      <div className="space-y-2">
        <Button variant="primary" size="lg" className="w-full animate-fade-up [animation-delay:200ms]" onClick={onAddStudent}>
          <IconPlus className="h-5 w-5" /> Додати першого учня
        </Button>
        {isEmpty(data) && (
          <Button
            className="w-full animate-fade-up [animation-delay:260ms]"
            onClick={async () => {
              await addDemoData(store, today())
              toast('Додано тестових учнів — їх можна видалити в Налаштуваннях')
            }}
          >
            <IconSparkles className="h-5 w-5" /> Спершу подивитися на прикладі
          </Button>
        )}
      </div>
    </div>
  )
}
