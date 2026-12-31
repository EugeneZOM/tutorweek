import { breakEmoji } from '../domain/breakEmoji'
import { NameLine } from './TrialTag'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useData } from '../data/useData'
import { newId } from '../data/store'
import { addDays, addMinutes, combine, datePart, formatDayLong, formatDuration, formatDayMedium, formatDayShort, formatRange, timePart, EARLIEST_START } from '../domain/dates'
import { chargedBy, lessonsReleased, moneyChange, ownDetails, stillScheduled, withBreakChange, withLesson } from '../domain/studies'
import { freeStart, usualLesson } from '../domain/extraLesson'
import { NO_SUBJECT, findOverlaps, getOccurrences, priceAt, priceToSave, type Occurrence } from '../domain/occurrences'
import type { Break, Lesson, LessonStatus } from '../domain/types'
import { reasonLabel, t } from '../i18n'
import { whole } from '../i18n/tidy'
import { Rich } from '../ui/Rich'
import { confirmAction, cx, fmtMoney, toast } from '../ui/format'
import { IconBan, IconCheck, IconChevronRight, IconClock, IconTrash, IconUndo, IconUserX } from '../ui/icons'
import { Avatar, Badge, Button, Field, Fold, Hint, Input, MoneyInput, Segmented, Sheet, SheetAction, Warning } from '../ui/kit'
import { calm } from '../ui/motion'
import { expectMoment } from '../ui/moments'
import { DurationPicker } from './common'
import { BreakSheet } from './breaks'
import { chargeNote, confirmCharge } from './confirmCharge'
import { LessonGoals } from './goals'
import { SubjectBadge, SubjectPicker } from './subjects'

function useOverlapWarning(id: string, date: string, time: string, duration: number) {
  const { data, now } = useData()
  return useMemo(() => {
    if (!date || !time) return []
    const start = combine(date, time)
    const day = getOccurrences(data, date, date, now)
    const names = new Map(data.students.map((s) => [s.id, s.name]))
    return findOverlaps(day, { id, start, end: addMinutes(start, duration) }).map(
      (o) => `${timePart(o.start)} — ${whole(names.get(o.studentId) ?? '')}`,
    )
  }, [data, now, id, date, time, duration])
}

/** Day and start of a lesson, the same when adding and when moving one. */
function WhenFields({ date, onDate, time, onTime }: { date: string; onDate: (v: string) => void; time: string; onTime: (v: string) => void }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t.common.day}>
          <Input type="date" min={EARLIEST_START} value={date} onChange={(e) => onDate(e.target.value)} />
        </Field>
        <Field label={t.common.start}>
          <Input type="time" value={time} step={300} onChange={(e) => onTime(e.target.value)} />
        </Field>
      </div>
      {!!date && date < EARLIEST_START && <Warning>{t.student.badStart}</Warning>}
    </>
  )
}

interface Details {
  subjectId?: string
  duration: number
  price: string
  note: string
}

/** The rest of a lesson, the same when adding and when changing one. */
function DetailFields({ value, onChange }: { value: Details; onChange: (patch: Partial<Details>) => void }) {
  return (
    <div className="space-y-5">
      <Field label={t.lesson.subject}>
        <SubjectPicker value={value.subjectId} onChange={(subjectId) => onChange({ subjectId })} />
      </Field>
      <Field label={t.common.duration}>
        <DurationPicker value={value.duration} onChange={(duration) => onChange({ duration })} />
      </Field>
      <Field label={t.lesson.price} hint={t.lesson.priceHint}>
        <MoneyInput value={value.price} onValue={(price) => onChange({ price })} />
      </Field>
      <Field label={t.common.note}>
        <Input value={value.note} onChange={(e) => onChange({ note: e.target.value })} placeholder={t.lesson.notePlaceholder} />
      </Field>
    </div>
  )
}

const badPrice = (price: string) => price.trim() === '' || !Number.isFinite(Number(price))

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const STATUS_TILES: { status: LessonStatus; icon: ReactNode; on: string }[] = [
  { status: 'done', icon: <IconCheck className="h-5 w-5" />, on: 'bg-emerald-700 text-white shadow-emerald-500/30' },
  { status: 'planned', icon: <IconClock className="h-5 w-5" />, on: 'bg-indigo-600 text-white shadow-indigo-500/30' },
  { status: 'cancelled', icon: <IconBan className="h-5 w-5" />, on: 'bg-slate-600 text-white shadow-slate-500/30' },
  { status: 'missed', icon: <IconUserX className="h-5 w-5" />, on: 'bg-amber-700 text-white shadow-amber-500/30' },
]

export function LessonSheet({ occurrence: o, onClose }: { occurrence: Occurrence; onClose: () => void }) {
  const { data, ledger, store, now } = useData()
  const student = data.students.find((s) => s.id === o.studentId)
  const [date, setDate] = useState(datePart(o.start))
  const [time, setTime] = useState(timePart(o.start))
  const [duration, setDuration] = useState(o.duration)
  const [typedPrice, setPrice] = useState<string | null>(null)
  const [note, setNote] = useState(o.note ?? '')
  const [subjectId, setSubjectId] = useState(o.subjectId)
  const [showMore, setShowMore] = useState(false)
  const overlaps = useOverlapWarning(o.id, date, time, duration)
  const alloc = ledger.byStudent.get(o.studentId)?.balance.allocations.get(o.id)
  const forecast = ledger.byStudent.get(o.studentId)?.forecast.get(o.id)

  // until typed over, the field follows the day: a lesson without its own price takes that day's one
  const ownPrice = data.lessons.find((l) => l.id === o.id)?.price
  const price = typedPrice ?? String(Number.isFinite(ownPrice) ? ownPrice : priceAt(student, date || datePart(o.start)))

  const newStart = combine(date, time)
  const moved = newStart !== o.start
  const changed =
    moved || duration !== o.duration || (typedPrice !== null && Number(typedPrice) !== o.price) || note.trim() !== (o.note ?? '') || subjectId !== o.subjectId
  const scheduleSubject = data.schedules.find((s) => s.id === o.scheduleId)?.subjectId
  const past = o.end <= now

  const build = (patch: Partial<Lesson>): Lesson => {
    // the price is that of the day the lesson ends up on
    const day = datePart(patch.start ?? newStart)
    return {
      id: o.id,
      studentId: o.studentId,
      scheduleId: o.scheduleId,
      plannedStart: o.plannedStart,
      start: newStart,
      duration,
      status: o.status,
      price: priceToSave(student, day, ownPrice, typedPrice),
      note: note.trim() || undefined,
      // store only when it differs from the schedule's subject
      subjectId: subjectId !== scheduleSubject ? (subjectId ?? NO_SUBJECT) : undefined,
      chargeMissed: o.status === 'missed' && o.charged ? true : undefined,
      // saved by hand: no longer the pause's to bring back
      pausedBy: undefined,
      ...patch,
    }
  }

  const autoDone = o.status === 'planned' && o.effectiveStatus === 'done'
  const [breakSheet, setBreakSheet] = useState<{ existing?: Break; from: string; to: string } | null>(null)

  if (o.effectiveStatus === 'paused') return <PausedLessonSheet o={o} onClose={onClose} />

  /** "Still on holidays": extend a break that ended shortly before, or start a new one. */
  const stillAway = () => {
    const d = datePart(o.start)
    const recent = data.breaks
      .filter((b) => b.studentId === o.studentId && b.to < d && b.to >= addDays(d, -21))
      // lessons held since mean the student came back: stretching that pause would un-bill them
      .filter((b) => !(ledger.byStudent.get(o.studentId)?.occurrences ?? []).some((x) => x.id !== o.id && x.charged && datePart(x.start) > b.to && datePart(x.start) < d))
      .sort((a, b) => b.to.localeCompare(a.to))[0]
    setBreakSheet(recent ? { existing: recent, from: recent.from, to: d } : { from: d, to: addDays(d, 6) })
  }
  const isFutureMove = newStart > now
  // status buttons save what the fields say, so those must hold a whole lesson
  const timePassed = !!date && !!time && addMinutes(newStart, duration) <= now
  const incomplete = !date || date < EARLIEST_START || !time || duration <= 0

  return (
    <Sheet
      title={
        <span className="flex items-center gap-3">
          {student && <Avatar name={student.name} size={40} />}
          <NameLine name={student?.name ?? t.common.lesson} studentId={student?.id} />
        </span>
      }
      onClose={onClose}
    >
      {(close) => (
        <div className="space-y-6">
          <div className="space-y-2">
            <div className="text-[15px] text-slate-600 dark:text-slate-300">
              {cap(formatDayLong(datePart(o.start)))}, {timePart(o.start)}–{timePart(o.end)}
              {o.moved && o.plannedStart && <span className="text-muted">{'\u00a0· '}{t.lesson.wasPlanned(datePart(o.plannedStart) === datePart(o.start) ? timePart(o.plannedStart) : `${formatDayMedium(datePart(o.plannedStart))}, ${timePart(o.plannedStart)}`)}</span>}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <SubjectBadge subjectId={o.subjectId} />
              {alloc && alloc.unpaid > 0 && <Badge tone="red">{t.lesson.unpaid(fmtMoney(alloc.unpaid))}</Badge>}
              {alloc && alloc.unpaid === 0 && (alloc.packageId || o.price > 0) && <Badge tone="green">✓ {alloc.packageId ? t.lesson.paidPackage : t.lesson.paid}</Badge>}
              {!alloc && forecast && forecast.unpaid === 0 && (forecast.packageId || o.price > 0) && o.effectiveStatus === 'planned' && <Badge tone="green">{t.lesson.prepaid}</Badge>}
              {!alloc?.packageId && <Badge>{fmtMoney(o.price)}</Badge>}
            </div>
          </div>

          {autoDone && (
            <Hint>
              <Rich text={t.lesson.autoDone} />
            </Hint>
          )}

          <section className="space-y-2.5">
            <h3 className="text-[15px] font-bold">{past ? t.lesson.howWent : t.lesson.statusTitle}</h3>
            <div className="grid grid-cols-2 gap-2">
              {STATUS_TILES.map((tile) => {
                const on = o.effectiveStatus === tile.status
                // not started yet: it can't have been given or missed
                const tooEarly = isFutureMove && (tile.status === 'done' || tile.status === 'missed')
                return (
                  <button
                    key={tile.status}
                    aria-pressed={on}
                    disabled={!on && (tooEarly || incomplete || (tile.status === 'planned' && timePassed))}
                    onClick={() => {
                      if (on) return
                      const lesson = build({
                        status: tile.status,
                        chargeMissed: undefined,
                        // called off where it was: a time tried out in the fields was not agreed on
                        ...(tile.status === 'cancelled' && { start: o.start, duration: o.duration }),
                      })
                      expectMoment(`status:${o.id}`)
                      void store.put('lessons', lesson)
                      toast(t.lesson.statusToast[tile.status])
                      close()
                    }}
                    className={cx(
                      'flex items-center gap-2.5 rounded-2xl p-3 text-left transition-all duration-200 active:scale-[0.97] disabled:opacity-40',
                      on ? cx('shadow-lg', tile.on) : 'bg-slate-100 dark:bg-slate-800',
                    )}
                  >
                    <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl max-[350px]:hidden', on ? 'bg-white/20' : 'bg-white text-muted dark:bg-slate-700 dark:text-slate-300')}>
                      {tile.icon}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm leading-tight font-semibold">{t.status[tile.status]}</span>
                      <span className={cx('block text-xs leading-tight', on ? 'text-white' : 'text-muted')}>{t.lesson.hints[tile.status]}</span>
                    </span>
                  </button>
                )
              })}
            </div>
            {o.effectiveStatus === 'missed' ? (
              <button
                type="button"
                aria-pressed={o.status === 'missed' && !!o.charged}
                disabled={isFutureMove || incomplete}
                onClick={() => {
                  const next = !(o.status === 'missed' && o.charged)
                  expectMoment(`status:${o.id}`)
                  void store.put('lessons', build({ status: 'missed', chargeMissed: next || undefined }))
                  toast(next ? t.lesson.willBeCharged : t.lesson.notCharged)
                  close()
                }}
                className="flex w-full animate-fade-in items-center gap-3 rounded-2xl bg-amber-50 p-3 text-left transition active:scale-[0.98] disabled:opacity-40 dark:bg-amber-950/40"
              >
                <span className="text-xl">💰</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{t.lesson.chargeMiss}</span>
                  <span className="block text-xs text-muted">{t.lesson.chargeMissText}</span>
                </span>
                <span className={cx('relative h-7 w-12 shrink-0 rounded-full transition-colors duration-300', (o.status === 'missed' && o.charged) ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-600')}>
                  <span className={cx('absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform duration-300 ease-(--ease-spring)', (o.status === 'missed' && o.charged) && 'translate-x-5')} />
                </span>
              </button>
            ) : (
              <p className="px-1 text-xs text-muted">{t.lesson.freeHint}</p>
            )}
            {timePassed && o.effectiveStatus !== 'planned' && <p className="px-1 text-xs text-muted">{t.lesson.plannedHint}</p>}
            {isFutureMove && <p className="px-1 text-xs text-muted">{t.lesson.futureHint}</p>}
          </section>

          <LessonGoals occurrence={o} />

          <section className="space-y-3">
            <h3 className="text-[15px] font-bold">{t.lesson.moveTitle}</h3>
            <div className="grid grid-cols-4 gap-2">
              {[-60, -30, 30, 60].map((m) => (
                <Button
                  key={m}
                  size="sm"
                  className="whitespace-nowrap"
                  disabled={!date || !time}
                  onClick={() => {
                    const next = addMinutes(newStart, m)
                    setDate(datePart(next))
                    setTime(timePart(next))
                  }}
                >
                  {m > 0 ? '+' : '−'}
                  {Math.abs(m) === 60 ? t.lesson.hourStep : t.lesson.halfStep}
                </Button>
              ))}
            </div>
            <WhenFields date={date} onDate={setDate} time={time} onTime={setTime} />
            {overlaps.length > 0 && <Warning>{t.lesson.overlap(overlaps.join(', '))}</Warning>}
          </section>

          <section className="rounded-2xl bg-slate-50 dark:bg-slate-800/60">
            <button type="button" aria-expanded={showMore} className="flex min-h-14 w-full items-center gap-3 px-3.5 py-2.5 text-left" onClick={() => setShowMore(!showMore)}>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-bold">{t.lesson.details}</span>
                <span className="block text-xs text-muted wrap-anywhere">
                  {[data.subjects.find((x) => x.id === subjectId)?.name, duration > 0 && formatDuration(duration), !badPrice(price) && fmtMoney(Number(price)), note.trim()].filter(Boolean).join('\u00a0· ')}
                </span>
              </span>
              <IconChevronRight className={cx('h-4 w-4 shrink-0 text-muted transition-transform duration-300', showMore ? '-rotate-90' : 'rotate-90')} />
            </button>
            <Fold open={showMore}>
              <div className="px-3.5 pt-2 pb-4">
                <DetailFields
                  value={{ subjectId, duration, price, note }}
                  onChange={(patch) => {
                    if ('subjectId' in patch) setSubjectId(patch.subjectId)
                    if (patch.duration !== undefined) setDuration(patch.duration)
                    if (patch.price !== undefined) setPrice(patch.price)
                    if (patch.note !== undefined) setNote(patch.note)
                  }}
                />
              </div>
            </Fold>
          </section>

          {changed && (
            <SheetAction>
              <Button
                variant="primary"
                size="lg"
                className="w-full animate-fade-up"
                disabled={incomplete || badPrice(price)}
                onClick={async () => {
                  // moved into the future it is yet to happen, whatever became of it before
                  const lesson = build(moved && isFutureMove ? { status: 'planned', chargeMissed: undefined } : {})
                  if (!(await confirmCharge(chargedBy(data, withLesson(data, o.id, lesson), now)))) return
                  if (moved) expectMoment(`row:${lesson.id}`)
                  void store.put('lessons', lesson)
                  toast(moved ? t.lesson.movedTo(`${datePart(newStart) === datePart(o.start) ? '' : formatDayMedium(date) + ', '}${time}`) : t.lesson.changesSaved)
                  close()
                }}
              >
                {moved && !incomplete ? t.lesson.moveTo(`${datePart(newStart) === datePart(o.start) ? '' : formatDayMedium(date) + ', '}${time}`) : t.lesson.saveChanges}
              </Button>
            </SheetAction>
          )}

          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            {o.scheduleId && (
              <Button variant="ghost" size="sm" onClick={stillAway}>
                {t.lesson.away}
              </Button>
            )}
            {o.stored && stillScheduled(data, o) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={async () => {
                  const own = ownDetails(data, o.id)
                  const message = [
                    own.length > 0 && t.lesson.restoreText(own.map((k) => t.lesson.own[k]).join(', ')),
                    chargeNote(moneyChange(data, withLesson(data, o.id), now)),
                  ]
                    .filter(Boolean)
                    .join(' ')
                  const ok =
                    !message ||
                    (await confirmAction({
                      title: t.lesson.restoreTitle,
                      message,
                      confirmLabel: t.lesson.restoreConfirm,
                      cancelLabel: t.common.back,
                      danger: own.length > 0,
                    }))
                  if (!ok) return
                  void store.remove('lessons', o.id)
                  toast(t.lesson.restored)
                  close()
                }}
              >
                <IconUndo className="h-4 w-4" /> {t.lesson.restore}
              </Button>
            )}
            {o.stored && !stillScheduled(data, o) && (
              <Button
                variant="danger"
                size="sm"
                className="w-full"
                onClick={async () => {
                  // a newer weekly day at the same time may show its own lesson in this one's place
                  const note = chargeNote(chargedBy(data, withLesson(data, o.id), now))
                  const ok = await confirmAction({
                    title: t.lesson.deleteTitle,
                    message: [t.lesson.deleteText, note].filter(Boolean).join(' '),
                    confirmLabel: t.common.delete,
                    danger: true,
                  })
                  if (!ok) return
                  void store.remove('lessons', o.id)
                  toast(t.lesson.deleted)
                  close()
                }}
              >
                <IconTrash className="h-4 w-4" /> {t.lesson.delete}
              </Button>
            )}
          </div>
          {breakSheet && (
            <BreakSheet
              studentId={o.studentId}
              existing={breakSheet.existing}
              defaultFrom={breakSheet.from}
              defaultTo={breakSheet.to}
              lessonId={o.id}
              onClose={(changed) => {
                setBreakSheet(null)
                // dismissing the pause returns to the lesson; after a change the lesson card is out of date
                if (changed) close()
              }}
            />
          )}
        </div>
      )}
    </Sheet>
  )
}

function PausedLessonSheet({ o, onClose }: { o: Occurrence; onClose: () => void }) {
  const { data, store, now } = useData()
  const student = data.students.find((s) => s.id === o.studentId)
  const brk = data.breaks.find((b) => b.id === o.breakId)
  const [editing, setEditing] = useState(false)
  const d = datePart(o.start)
  const own = !!brk?.studentId

  return (
    <Sheet
      title={
        <span className="flex items-center gap-3">
          {student && <Avatar name={student.name} size={40} />}
          <NameLine name={student?.name ?? t.common.lesson} studentId={student?.id} />
        </span>
      }
      onClose={onClose}
    >
      {(close) => (
        <div className="space-y-5">
          <div className="rounded-3xl bg-linear-to-br from-sky-700 to-cyan-800 p-5 text-white shadow-lg shadow-sky-500/25">
            <div className="text-3xl">{breakEmoji(brk?.reason)}</div>
            <div className="mt-2 text-lg font-bold">{own
              ? brk?.reason ? reasonLabel(brk.reason) : t.common.pause
              : t.day.yourBreak(brk?.reason ? reasonLabel(brk.reason) : t.day.vacationWord)}</div>
            {brk && <div className="text-sm text-white">{formatRange(brk.from, brk.to)}</div>}
          </div>
          <p className="text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
            <Rich text={t.lesson.pausedText(formatDayShort(d), timePart(o.start))} />
          </p>
          <div className="space-y-2">
            <Button
              variant="primary"
              className="w-full"
              onClick={async () => {
                const lesson: Lesson = {
                  id: o.id,
                  studentId: o.studentId,
                  scheduleId: o.scheduleId,
                  plannedStart: o.plannedStart,
                  start: o.start,
                  duration: o.duration,
                  status: o.end <= now ? 'done' : 'planned',
                }
                if (!(await confirmCharge(chargedBy(data, withLesson(data, o.id, lesson), now)))) return
                void store.put('lessons', lesson)
                toast(t.lesson.backInSchedule)
                close()
              }}
            >
              {t.lesson.happensAnyway}
            </Button>
            {brk && brk.from < d && (
              <Button
                className="w-full"
                onClick={async () => {
                  const shortened = { ...brk, to: addDays(d, -1) }
                  if (!(await confirmCharge(chargedBy(data, withBreakChange(data, brk, shortened), now)))) return
                  void store.put('breaks', shortened)
                  for (const l of lessonsReleased(data, brk.id, shortened)) void store.put('lessons', l)
                  toast(own ? t.lesson.returnedEarly(formatDayMedium(d)) : t.lesson.vacationShortened)
                  close()
                }}
              >
                {own ? t.lesson.fromThisDay : t.lesson.endVacationBefore}
              </Button>
            )}
            {brk && (
              <Button variant="ghost" size="sm" className="w-full" onClick={() => setEditing(true)}>
                {t.lesson.changeDates}
              </Button>
            )}
          </div>
          {editing && brk && (
            <BreakSheet
              existing={brk}
              onClose={(changed) => {
                setEditing(false)
                if (changed) close()
              }}
            />
          )}
        </div>
      )}
    </Sheet>
  )
}

export function NewLessonSheet({ date: initialDate, onClose }: { date: string; onClose: () => void }) {
  const { data, store, now } = useData()
  const students = data.students.filter((s) => !s.archived).sort((a, b) => a.name.localeCompare(b.name, t.locale))
  const [studentId, setStudentId] = useState(students.length === 1 ? students[0].id : '')
  const student = data.students.find((s) => s.id === studentId)
  const [date, setDate] = useState(initialDate)
  // the time offered must not run on while the form is being filled in
  const [openedAt] = useState(now)
  // until typed over, the fields follow the student and the day
  const [typedTime, setTime] = useState<string | null>(null)
  const [typed, setTyped] = useState<Partial<Details>>({})
  const usual = usualLesson(data.schedules, studentId, date || initialDate)
  const duration = typed.duration ?? usual.duration
  const free = useMemo(
    () => (date ? freeStart(getOccurrences(data, date, date, openedAt), date, usual.time, duration, openedAt) : usual.time),
    [data, date, usual.time, duration, openedAt],
  )
  const time = typedTime ?? free
  const subjectId = 'subjectId' in typed ? typed.subjectId : (usual.subjectId ?? data.schedules.find((s) => s.studentId === studentId && s.subjectId)?.subjectId)
  const price = typed.price ?? (student ? String(priceAt(student, date || initialDate)) : '')
  const note = typed.note ?? ''
  const whoRef = useRef<HTMLDivElement>(null)
  const start = combine(date, time)
  const [kind, setKind] = useState<'planned' | 'done'>('planned')
  const overlaps = useOverlapWarning('', date, time, duration)

  return (
    <Sheet title={t.lesson.extraTitle} subtitle={t.lesson.extraSubtitle} onClose={onClose}>
      {(close) => (
        <div className="space-y-5">
          <Field label={t.lesson.withWhom}>
            <div ref={whoRef} className="flex scroll-mt-32 flex-wrap gap-2">
              {students.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={studentId === s.id}
                  onClick={() => {
                    setStudentId(s.id)
                    // what was set for one student is not meant for another
                    if (s.id !== studentId) setTyped(({ duration, note }) => ({ ...(duration !== undefined && { duration }), ...(note !== undefined && { note }) }))
                  }}
                  className={cx(
                    'flex min-h-11 max-w-full items-center gap-2 rounded-full py-1 pr-4 pl-1 text-left text-sm font-semibold transition-all active:scale-95',
                    studentId === s.id ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30' : 'bg-slate-100 dark:bg-slate-800',
                  )}
                >
                  <Avatar name={s.name} size={32} />
                  <span className="min-w-0 wrap-anywhere">{s.name}</span>
                </button>
              ))}
            </div>
          </Field>
          <WhenFields date={date} onDate={setDate} time={time} onTime={setTime} />
          {start <= now && addMinutes(start, duration) > now && (
            <Field label={t.lesson.happened}>
              <Segmented
                value={kind}
                onChange={setKind}
                options={[
                  { value: 'done', label: t.lesson.yesDone },
                  { value: 'planned', label: t.lesson.notYet },
                ]}
              />
            </Field>
          )}
          <DetailFields value={{ subjectId, duration, price, note }} onChange={(patch) => setTyped((was) => ({ ...was, ...patch }))} />
          <SheetAction>
            {/* fixed with the button: the lesson can be added without scrolling down to it */}
            {overlaps.length > 0 && <div className="mb-3"><Warning>{t.lesson.overlap(overlaps.join(', '))}</Warning></div>}
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={!!studentId && (!date || date < EARLIEST_START || !time || duration <= 0 || badPrice(price))}
              onClick={async () => {
                if (!studentId) return whoRef.current?.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' })
                const lesson: Lesson = {
                  id: newId(),
                  studentId,
                  start,
                  duration,
                  // once its time is over it counts as given either way
                  status: start > now ? 'planned' : addMinutes(start, duration) > now ? kind : 'done',
                  subjectId,
                  price: priceToSave(student, date, undefined, typed.price ?? null),
                  note: note.trim() || undefined,
                }
                // one dated back is charged as soon as it is saved
                if (addMinutes(start, duration) <= now && !(await confirmCharge(chargedBy(data, withLesson(data, lesson.id, lesson), now)))) return
                expectMoment(`row:${lesson.id}`)
                void store.put('lessons', lesson)
                toast(t.lesson.added)
                close()
              }}
            >
              {studentId ? t.lesson.addLesson : t.lesson.chooseStudent}
            </Button>
          </SheetAction>
        </div>
      )}
    </Sheet>
  )
}
