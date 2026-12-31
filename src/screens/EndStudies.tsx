import { useMemo, useState } from 'react'
import { useData } from '../data/useData'
import { EARLIEST_START, addDays, datePart, formatDayShort, formatDayShortDated, today, weekdayEvery } from '../domain/dates'
import { chargedByResume, planEnd, planResume, previousSlots, restorableSlots } from '../domain/studies'
import { newId } from '../data/store'
import { buildLedger } from '../domain/ledger'
import { lessonSpan, settleEnd } from '../domain/occurrences'
import type { Student } from '../domain/types'
import { t } from '../i18n'
import { Rich } from '../ui/Rich'
import { confirmAction, cx, fmtMoney, lessonsWord, toast } from '../ui/format'
import { Button, Field, Hint, Input, Sheet, SheetAction, Warning } from '../ui/kit'

/**
 * "The student stops studying": schedules end on the chosen day, planned lessons after it are removed,
 * history / payments / debts stay. Optionally hides the student in the archive.
 */
export function EndStudiesSheet({ student, onClose, onRefund, onArchived }: { student: Student; onClose: () => void; onRefund: () => void; onArchived: () => void }) {
  const { data, ledger, store, now } = useData()
  const sl = ledger.byStudent.get(student.id)
  const todayDate = today()
  const lastPast = useMemo(() => {
    const past = (sl?.occurrences ?? []).filter((o) => o.start <= now)
    return lessonSpan(past).last
  }, [sl, now])
  const [end, setEnd] = useState(lastPast ? datePart(lastPast.start) : todayDate)
  const [archive, setArchive] = useState(true)

  const futureLessons = (sl?.occurrences ?? []).filter((o) => datePart(o.start) > end && (o.effectiveStatus === 'planned' || o.effectiveStatus === 'paused')).length

  // what the chosen day does to the bill, worked out before anything is written
  const after = useMemo(() => {
    if (!end || end < EARLIEST_START) return sl
    const plan = planEnd(data, student, end, false)
    const changed = new Map(plan.schedules.map((s) => [s.id, s]))
    const removed = new Set(plan.remove)
    const cancelled = new Map(plan.cancel.map((l) => [l.id, l]))
    return buildLedger(
      {
        ...data,
        students: data.students.map((s) => (s.id === student.id ? plan.student : s)),
        schedules: data.schedules.map((s) => changed.get(s.id) ?? s),
        lessons: data.lessons.filter((l) => !removed.has(l.id)).map((l) => cancelled.get(l.id) ?? l),
      },
      now,
    ).byStudent.get(student.id)
  }, [data, student, end, now, sl])
  const b = after?.balance
  const prepaid = b ? b.moneyLeft > 0 || b.packageLeft > 0 : false
  // lessons already counted as given that the chosen day would take out of the history
  const lost = [...(sl?.balance.allocations.keys() ?? [])].filter((id) => !b?.allocations.has(id)).length

  // a lesson still ahead keeps the student in the list until it has been held
  const canArchive = end < todayDate || (end === todayDate && !(sl?.occurrences ?? []).some((o) => datePart(o.start) === end && o.end > now && o.effectiveStatus === 'planned'))
  const archived = archive && canArchive

  const finish = async (close: () => void, refund = false) => {
    if (lost > 0) {
      const ok = await confirmAction({
        title: t.endStudies.lostTitle,
        message: t.endStudies.lost(lessonsWord(lost), formatDayShortDated(end)),
        confirmLabel: t.endStudies.lostConfirm,
        danger: true,
      })
      if (!ok) return
    }
    const plan = planEnd(data, student, end, archived)
    for (const s of plan.schedules) void store.put('schedules', s)
    for (const id of plan.remove) void store.remove('lessons', id)
    for (const l of plan.cancel) void store.put('lessons', l)
    void store.put('students', plan.student)
    toast(archived ? t.endStudies.doneArchived : t.endStudies.done)
    close()
    // the refund form works from the balance as it now is, so it comes after the ending
    if (refund) setTimeout(onRefund, 230)
    else if (archived) setTimeout(onArchived, 230)
  }

  return (
    <Sheet title={t.endStudies.title} subtitle={student.name} onClose={onClose}>
      {(close) => (
        <div className="space-y-5">
          <Field label={t.endStudies.last} hint={lastPast ? t.endStudies.lastHint(formatDayShortDated(datePart(lastPast.start))) : undefined}>
            <Input type="date" min={EARLIEST_START} value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>

          <Hint>
            {futureLessons > 0 ? t.endStudies.removesFuture : t.endStudies.noFuture}
          </Hint>

          {lost > 0 && (
            <Warning>
              <Rich text={t.endStudies.lost(lessonsWord(lost), formatDayShortDated(end))} />
            </Warning>
          )}
          {b && b.debtAmount > 0 && (
            <Warning>
              <Rich text={t.endStudies.debt(fmtMoney(b.debtAmount), lessonsWord(b.debtCount))} />
            </Warning>
          )}
          {prepaid && b && (
            <div className="space-y-2 rounded-2xl bg-emerald-50 p-3.5 text-[13px] leading-relaxed text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
              <div>
                <Rich
                  text={t.endStudies.prepaid(
                    [b.packageLeft ? t.endStudies.packageLeft(lessonsWord(b.packageLeft)) : '', b.moneyLeft ? fmtMoney(b.moneyLeft) : ''].filter(Boolean).join(', '),
                  )}
                />
              </div>
              {/* with lessons still ahead, part of the prepayment is theirs: nothing to give back yet */}
              {canArchive && (
                <Button size="sm" className="bg-white! dark:bg-emerald-900!" disabled={!end || end < EARLIEST_START} onClick={() => void finish(close, true)}>
                  {t.endStudies.refund}
                </Button>
              )}
            </div>
          )}

          <button
            type="button"
            aria-pressed={archived}
            disabled={!canArchive}
            onClick={() => setArchive(!archive)}
            className="flex w-full items-center gap-3 rounded-2xl bg-slate-50 p-3 text-left transition active:scale-[0.98] disabled:opacity-60 dark:bg-slate-800/60"
          >
            <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2 transition', archived ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 dark:border-slate-600')}>
              {archived && '✓'}
            </span>
            <span>
              <span className="block text-sm font-semibold">{t.endStudies.archive}</span>
              <span className="block text-xs text-muted">{canArchive ? t.endStudies.archiveText : t.endStudies.archiveLater}</span>
            </span>
          </button>

          <SheetAction>
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={!end || end < EARLIEST_START}
              onClick={() => void finish(close)}
            >
              {t.endStudies.button}
            </Button>
          </SheetAction>
        </div>
      )}
    </Sheet>
  )
}

/** "The student is back": choose the return date and optionally restore the previous weekly slots. */
export function ResumeSheet({ student: saved, onClose }: { student: Student; onClose: () => void }) {
  const { data, store, now } = useData()
  const student = settleEnd(data, saved, today())
  const [date, setDate] = useState(today())
  const slots = date ? restorableSlots(data, student, date) : previousSlots(data, student)
  const [restore, setRestore] = useState(true)
  const valid = !!date && date >= EARLIEST_START
  // a date in the past bills the lessons since: worked out before anything is written
  const billed = valid ? chargedByResume(data, student, date, restore, now) : { count: 0, amount: 0, debt: 0 }
  const billedText = () =>
    t.endStudies.billed(lessonsWord(billed.count), fmtMoney(billed.amount), formatDayShortDated(date)) + (billed.debt > 0 ? ` ${t.endStudies.billedDebt(fmtMoney(billed.debt))}` : '')
  // days added since the end that start on the return date or later: the student has them already
  const addedFrom = data.schedules
    .filter((s) => s.studentId === student.id && !s.to && s.from >= date && s.from > (student.endedAt ?? ''))
    .map((s) => s.from)
    .sort()[0]

  return (
    <Sheet title={t.endStudies.resumeTitle} subtitle={student.name} onClose={onClose}>
      {(close) => (
        <div className="space-y-5">
          <Field label={t.endStudies.resumeFrom}>
            <Input type="date" min={EARLIEST_START} value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          {student.endedAt && date > addDays(student.endedAt, 1) && (
            <Hint>
              {t.endStudies.gap(formatDayShort(student.endedAt), date ? formatDayShort(date) : '…')}
            </Hint>
          )}
          {slots.length > 0 ? (
            <button
              type="button"
              aria-pressed={restore}
              onClick={() => setRestore(!restore)}
              className="flex w-full items-start gap-3 rounded-2xl bg-slate-50 p-3 text-left transition active:scale-[0.98] dark:bg-slate-800/60"
            >
              <span className={cx('mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2 transition', restore ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 dark:border-slate-600')}>
                {restore && '✓'}
              </span>
              <span>
                <span className="block text-sm font-semibold">{t.endStudies.restore}</span>
                <span className="block text-xs text-muted">
                  {slots.map((s) => t.dates.everyAt(weekdayEvery(s.weekday), s.time)).join(', ')}
                </span>
              </span>
            </button>
          ) : (
            !addedFrom && <p className="text-sm text-muted">{t.endStudies.addDaysLater}</p>
          )}
          {billed.count > 0 && (
            <Warning>
              <Rich text={billedText()} />
            </Warning>
          )}
          <SheetAction>
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={!valid}
              onClick={async () => {
                if (billed.count > 0) {
                  const ok = await confirmAction({ title: t.endStudies.billedTitle, message: billedText().replace(/\*\*/g, ''), confirmLabel: t.endStudies.billedConfirm, cancelLabel: t.common.back })
                  if (!ok) return
                }
                const plan = planResume(data, student, date, restore)
                for (const s of plan.close) void store.put('schedules', s)
                for (const s of plan.create) void store.put('schedules', { ...s, id: newId() })
                for (const l of plan.detach) void store.put('lessons', l)
                void store.put('students', plan.student)
                // the day lessons actually start: restored ones at once, else the first day added for later
                const start = restore && slots.length ? date : addedFrom
                toast(start ? t.endStudies.resumed(formatDayShort(start)) : t.endStudies.resumedNoSlots)
                close()
              }}
            >
              {t.endStudies.resume}
            </Button>
          </SheetAction>
        </div>
      )}
    </Sheet>
  )
}
