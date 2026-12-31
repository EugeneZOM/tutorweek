import { STATUS_META } from './statusMeta'
import { NameLine } from './TrialTag'
import { breakEmoji } from '../domain/breakEmoji'
import { useEffect, useMemo, useState } from 'react'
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
  weekdayInline,
  weekdayShort,
} from '../domain/dates'
import { getOccurrences, lessonSpan, type Occurrence } from '../domain/occurrences'
import { reasonLabel, t } from '../i18n'
import { cx, fmtMoney, greeting, lessonsWord, toast } from '../ui/format'
import { IconCalendar, IconChevronLeft, IconChevronRight, IconPlus, IconSparkles, IconUsers, IconWallet } from '../ui/icons'
import { addDemoData, isEmpty } from '../data/demo'
import { LanguagePicker } from '../ui/LanguagePicker'
import { Avatar, Badge, Button, Card, Empty } from '../ui/kit'
import { RowList } from '../ui/RowList'
import { BeachScene, CatScene, DayDoneScene } from '../ui/scenes'
import { useSwipe } from '../ui/swipe'
import { StatusBadge } from './common'
import { LessonSheet, NewLessonSheet } from './LessonSheet'
import { SubjectBadge } from './subjects'
import { NextLessonCard } from './NextLessonCard'
import { BirthdayReminders, DayBirthdays } from './birthdays'
import { birthdaysBetween } from '../domain/people'

/** "пт 13.11" */
function shortDay(d: string) {
  const dt = parseDate(d)
  return `${weekdayInline(((dt.getDay() + 6) % 7) + 1)} ${dt.getDate()}.${String(dt.getMonth() + 1).padStart(2, '0')}`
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
  const daySwipe = useSwipe((step) => go(addDays(date, step)))
  const weekSwipe = useSwipe((step) => go(addDays(date, step * 7)))

  if (data.students.length === 0) return <Welcome onAddStudent={onAddStudent} />

  const isActive = (o: Occurrence) => o.effectiveStatus === 'planned' || o.effectiveStatus === 'done'
  const active = dayLessons.filter(isActive)
  const vacation = data.breaks.find((b) => !b.studentId && b.from <= date && date <= b.to)
  const breaksById = new Map(data.breaks.map((b) => [b.id, b]))
  // what the day earns, as in the finances: a package lesson has its own price, a charged no-show counts
  const dayTotal = dayLessons.filter((o) => isActive(o) || o.charged).reduce((s, o) => s + (ledger.byStudent.get(o.studentId)?.forecast.get(o.id)?.earned ?? o.price), 0)
  const isOver = date === todayDate && active.length > 0 && active.every((o) => o.end <= now)
  const selectedIdx = (parseDate(date).getDay() + 6) % 7
  const rel = relativeDay(date, todayDate)

  return (
    <div className="space-y-5">
      <header className="animate-fade-up px-1">
        <div className="text-sm font-medium text-muted">{greeting(Number(now.slice(11, 13)))} 👋</div>
        <h1 className="text-[28px] leading-tight font-bold tracking-tight">{t.day.title}</h1>
      </header>

      <NextLessonCard onOpen={setSelected} onGoTo={go} />
      <BirthdayReminders onOpenStudent={onOpenStudent} />

      <div {...weekSwipe.handlers} className="touch-pan-y touch-pinch-zoom">
        <Card className="overflow-x-clip p-3!">
          <div className="mb-2 flex items-center justify-between px-1">
            <button className="flex h-9 w-9 items-center justify-center rounded-full text-muted transition active:scale-90 active:bg-slate-100 dark:active:bg-slate-800" onClick={() => go(addDays(date, -7))} aria-label={t.day.prevWeek}>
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
                  {t.day.toToday}
                </button>
              )}
            </div>
            <button className="flex h-9 w-9 items-center justify-center rounded-full text-muted transition active:scale-90 active:bg-slate-100 dark:active:bg-slate-800" onClick={() => go(addDays(date, 7))} aria-label={t.day.nextWeek}>
              <IconChevronRight className="h-5 w-5" />
            </button>
          </div>
          <div ref={weekSwipe.moving}>
            <div
              key={weekStart}
              className={cx('relative grid grid-cols-7', weekAnim === 'right' && 'animate-slide-from-right', weekAnim === 'left' && 'animate-slide-from-left')}
            >
              <div
                className="absolute inset-y-0 left-0 w-[calc(100%/7)] p-0.5 transition-transform duration-300 ease-(--ease-spring)"
                style={{ transform: `translateX(${selectedIdx * 100}%)` }}
              >
                <div className="h-full rounded-2xl bg-linear-to-b from-indigo-600 to-violet-700 shadow-md shadow-indigo-500/30" />
              </div>
              {Array.from({ length: 7 }, (_, i) => {
                const d = addDays(weekStart, i)
                const count = week.filter((o) => datePart(o.start) === d && (o.effectiveStatus === 'planned' || o.effectiveStatus === 'done')).length
                const isSel = d === date
                return (
                  <button
                    key={d}
                    onClick={() => go(d)}
                    aria-pressed={isSel}
                    className={cx('relative z-10 flex flex-col items-center rounded-2xl py-2 transition-colors', isSel ? 'text-white' : d === todayDate ? 'text-indigo-600 dark:text-indigo-400' : '')}
                  >
                    {weekBirthdays.some((e) => e.date === d) && <span className="absolute -top-1 right-0.5 animate-pop text-[13px]">🎂</span>}
                    <span className={cx('text-[11px] font-semibold', !isSel && 'text-muted')}>{weekdayShort(i + 1)}</span>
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
          </div>
        </Card>
      </div>

      <div {...daySwipe.handlers} className="touch-pan-y touch-pinch-zoom space-y-5">
        <div ref={daySwipe.moving}>
          <div key={date} className={cx(dir === 'right' ? 'animate-slide-from-right' : dir === 'left' ? 'animate-slide-from-left' : 'animate-fade-up', 'space-y-3')}>
            <div className="flex items-end justify-between px-1">
              <div>
                <h2 className="text-xl font-bold tracking-tight">{rel ?? formatDayLong(date).replace(/^./, (c) => c.toUpperCase())}</h2>
                {rel && <div className="text-sm text-muted first-letter:uppercase dark:text-slate-400">{formatDayLong(date)}</div>}
              </div>
              {(active.length > 0 || dayTotal > 0) && (
                <div className="text-right text-sm">
                  {active.length > 0 && <div className="font-semibold">{lessonsWord(active.length)}</div>}
                  <div className="text-muted">{t.day.total(fmtMoney(dayTotal))}</div>
                </div>
              )}
            </div>


            <DayBirthdays events={weekBirthdays.filter((e) => e.date === date)} onOpenStudent={onOpenStudent} />

            {vacation && (
              <div className="flex animate-fade-up items-center gap-3 rounded-3xl bg-linear-to-br from-sky-700 to-cyan-800 p-4 text-white shadow-lg shadow-sky-500/25">
                {breakEmoji(vacation.reason) === '🏖️' ? <div className="-my-1 -ml-1 w-24 shrink-0"><BeachScene /></div> : <span className="text-3xl">{breakEmoji(vacation.reason)}</span>}
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{t.day.yourBreak(vacation.reason ? reasonLabel(vacation.reason) : t.day.vacationWord)}</div>
                  <div className="text-sm text-white">{formatRange(vacation.from, vacation.to)}{'\u00a0· '}{t.day.noScheduled}</div>
                </div>
              </div>
            )}

            {dayLessons.length === 0 && movedAway.length === 0 ? (
              <Empty icon={<IconCalendar className="h-6 w-6" />} scene={!vacation && <CatScene />} title={t.day.emptyTitle}>
                {date === todayDate ? t.day.emptyToday : t.day.emptyOther}
              </Empty>
            ) : (
              <RowList items={dayLessons} className="space-y-2.5">
                {(o, i) => {
                  const student = students.get(o.studentId)
                  if (o.effectiveStatus === 'paused') {
                    const b = o.breakId ? breaksById.get(o.breakId) : undefined
                    return (
                      <button
                        style={{ animationDelay: `${Math.min(i, 10) * 45}ms` }}
                        onClick={() => setSelected(o)}
                        className="flex w-full animate-fade-up items-center gap-3 rounded-3xl border-2 border-dashed border-slate-200 px-4 py-3 text-left transition active:scale-[0.98] dark:border-slate-800"
                      >
                        <span className="w-14 shrink-0 text-sm font-semibold text-muted tabular-nums line-through">{timePart(o.start)}</span>
                        <span className="min-w-0 flex-1">
                          <NameLine name={student?.name} studentId={o.studentId} className="text-sm font-semibold text-muted" />
                          <span className="text-xs text-muted">
                            {breakEmoji(b?.reason)} {b?.studentId ? (b.reason ? reasonLabel(b.reason) : t.common.pause) : t.day.yourVacation}
                            {b && ` ${t.day.until(formatRange(b.to, b.to))}`}
                          </span>
                        </span>
                        <IconChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
                      </button>
                    )
                  }
                  const unpaid = ledger.byStudent.get(o.studentId)?.balance.allocations.get(o.id)?.unpaid ?? 0
                  const off = o.status === 'cancelled' || o.status === 'missed'
                  return (
                    <Card delay={i} onClick={() => setSelected(o)} className="relative overflow-hidden">
                      <span className={cx('absolute inset-y-3 left-0 w-1 rounded-r-full', STATUS_META[o.effectiveStatus].bar)} />
                      <div className={cx('flex items-center gap-3 pl-1', off && 'text-muted')}>
                        <div className="w-14 shrink-0">
                          <div className={cx('text-lg leading-tight font-bold tabular-nums', off && 'line-through')}>{timePart(o.start)}</div>
                          <div className="text-xs text-muted">{formatDuration(o.duration)}</div>
                        </div>
                        {/* on the narrowest phones the room goes to the name and the badges */}
                        {student && <span className="shrink-0 max-[350px]:hidden"><Avatar name={student.name} size={38} /></span>}
                        <div className="min-w-0 flex-1">
                          <NameLine name={student?.name ?? '—'} studentId={o.studentId} className="font-semibold" />
                          <div className="mt-1 flex flex-wrap gap-1">
                            <SubjectBadge subjectId={o.subjectId} />
                            <StatusBadge o={o} />
                            {spans.get(o.studentId)?.first === o.id && <Badge tone="green">{t.day.firstLesson}</Badge>}
                            {spans.get(o.studentId)?.last === o.id && <Badge>{t.day.lastLesson}</Badge>}
                            {o.moved && o.plannedStart && (
                              <Badge tone="amber">
                                {t.day.movedFrom(datePart(o.plannedStart) === datePart(o.start) ? timePart(o.plannedStart) : shortDay(datePart(o.plannedStart)))}
                              </Badge>
                            )}
                            {unpaid > 0 && <Badge tone="red">{t.day.unpaid}</Badge>}
                            {!o.scheduleId && <Badge>{t.day.extra}</Badge>}
                          </div>
                          {o.note && <div className="mt-1 truncate text-xs text-muted">{o.note}</div>}
                        </div>
                        <IconChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
                      </div>
                    </Card>
                  )
                }}
              </RowList>
            )}
            {isOver && <DayOver count={active.length} night={now.slice(11) >= '17:00'} day={date} />}

            {movedAway.map((o) => (
              <button
                key={o.id}
                onClick={() => setSelected(o)}
                className="flex w-full animate-fade-up items-center gap-3 rounded-3xl border-2 border-dashed border-amber-200 px-4 py-3 text-left transition active:scale-[0.98] dark:border-amber-900"
              >
                <span className="w-14 shrink-0 text-sm font-semibold text-muted tabular-nums line-through">{timePart(o.plannedStart!)}</span>
                <span className="min-w-0 flex-1">
                  <NameLine name={students.get(o.studentId)?.name} studentId={o.studentId} className="text-sm font-semibold text-muted" />
                  <span className="text-xs text-amber-700 dark:text-amber-400">
                    {t.day.movedTo(`${shortDay(datePart(o.start))}, ${timePart(o.start)}`)}
                    {(o.effectiveStatus === 'missed' || o.effectiveStatus === 'cancelled') && `\u00a0· ${t.status[o.effectiveStatus].toLowerCase()}`}
                  </span>
                </span>
                <IconChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
              </button>
            ))}
          </div>
        </div>

        <Button className="w-full" onClick={() => setCreating(true)}>
          <IconPlus className="h-5 w-5" /> {t.day.addExtra}
        </Button>
      </div>

      {selected && <LessonSheet occurrence={selected} onClose={() => setSelected(null)} />}
      {creating && <NewLessonSheet date={date} onClose={() => setCreating(false)} />}
    </div>
  )
}

const OVER_KEY = 'tutorweek:day-over'

/** Under the last lesson once all of today's are held; its picture moves only the first time. */
function DayOver({ count, night, day }: { count: number; night: boolean; day: string }) {
  const [once] = useState(() => localStorage.getItem(OVER_KEY) !== day)
  useEffect(() => localStorage.setItem(OVER_KEY, day), [day])
  return (
    <Card className="flex animate-fade-up items-center gap-3.5 p-3!">
      <div className="w-24 shrink-0">
        <DayDoneScene night={night} once={once} />
      </div>
      <div className="min-w-0">
        <div className="font-semibold">{t.day.over}</div>
        <div className="text-sm text-muted">{t.day.overText(lessonsWord(count))}</div>
      </div>
    </Card>
  )
}

function Welcome({ onAddStudent }: { onAddStudent: () => void }) {
  const { data, store } = useData()
  const icons = [IconUsers, IconCalendar, IconWallet]
  const steps = t.day.steps.map((step, i) => ({ ...step, Icon: icons[i] }))
  return (
    <div className="space-y-5 pt-4">
      <div className="ml-auto max-w-60">
        <LanguagePicker size="sm" />
      </div>
      <div className="animate-fade-up rounded-[32px] bg-linear-to-br from-indigo-600 via-violet-600 to-fuchsia-700 p-6 text-white shadow-xl shadow-indigo-500/30">
        <div className="text-4xl">👋</div>
        <h1 className="mt-3 text-[28px] leading-tight font-bold tracking-tight">{t.day.welcome}</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-white">
          {t.day.welcomeText}
        </p>
      </div>
      <div className="space-y-2.5">
        {steps.map((s, i) => (
          <Card key={s.title} delay={i + 1} className="flex gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300">
              <s.Icon className="h-5 w-5" />
            </div>
            <div>
              <div className="font-semibold">
                <span className="text-indigo-700 dark:text-indigo-300">{i + 1}.</span> {s.title}
              </div>
              <div className="mt-0.5 text-sm leading-snug text-muted">{s.text}</div>
            </div>
          </Card>
        ))}
      </div>
      <div className="space-y-2">
        <Button variant="primary" size="lg" className="w-full animate-fade-up [animation-delay:200ms]" onClick={onAddStudent}>
          <IconPlus className="h-5 w-5" /> {t.day.addFirst}
        </Button>
        {isEmpty(data) && (
          <Button
            className="w-full animate-fade-up [animation-delay:260ms]"
            onClick={async () => {
              await addDemoData(store, today())
              toast(t.day.demoAdded)
            }}
          >
            <IconSparkles className="h-5 w-5" /> {t.day.tryDemo}
          </Button>
        )}
      </div>
    </div>
  )
}
