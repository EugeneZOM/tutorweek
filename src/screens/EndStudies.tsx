import { useMemo, useState } from 'react'
import { useData } from '../data/useData'
import { addDays, datePart, formatDayShort, today, weekdayEvery } from '../domain/dates'
import { lessonsToDetach, planResume, previousSlots } from '../domain/studies'
import { newId } from '../data/store'
import { lessonSpan, settleEnd } from '../domain/occurrences'
import type { Student } from '../domain/types'
import { t } from '../i18n'
import { Rich } from '../ui/Rich'
import { cx, fmtMoney, lessonsWord, toast } from '../ui/format'
import { Button, Field, Hint, Input, Sheet, Warning } from '../ui/kit'

/**
 * "The student stops studying": schedules end on the chosen day, planned lessons after it are removed,
 * history / payments / debts stay. Optionally hides the student in the archive.
 */
export function EndStudiesSheet({ student, onClose, onRefund, onArchived }: { student: Student; onClose: () => void; onRefund: () => void; onArchived: () => void }) {
  const { data, ledger, store, now } = useData()
  const sl = ledger.byStudent.get(student.id)
  const b = sl?.balance
  const todayDate = today()
  const lastPast = useMemo(() => {
    const past = (sl?.occurrences ?? []).filter((o) => o.start <= now)
    return lessonSpan(past).last
  }, [sl, now])
  const [end, setEnd] = useState(lastPast ? datePart(lastPast.start) : todayDate)
  const [archive, setArchive] = useState(true)

  const futureLessons = (sl?.occurrences ?? []).filter((o) => datePart(o.start) > end && (o.effectiveStatus === 'planned' || o.effectiveStatus === 'paused')).length
  const prepaid = b ? b.moneyLeft > 0 || b.packageLeft > 0 : false

  const finish = () => {
    for (const s of data.schedules) {
      if (s.studentId !== student.id || (s.to && s.to <= end)) continue
      if (s.from > end) void store.remove('schedules', s.id)
      else void store.put('schedules', { ...s, to: end })
    }
    for (const l of data.lessons) {
      if (l.studentId === student.id && datePart(l.start) > end && l.status === 'planned') void store.remove('lessons', l.id)
    }
    for (const l of lessonsToDetach(data, student.id, end)) void store.put('lessons', l)
    void store.put('students', { ...student, endedAt: end, archived: archive })
    toast(archive ? t.endStudies.doneArchived : t.endStudies.done)
  }

  return (
    <Sheet title={t.endStudies.title} subtitle={student.name} onClose={onClose}>
      {(close) => (
        <div className="space-y-5">
          <Field label={t.endStudies.last} hint={lastPast ? t.endStudies.lastHint(formatDayShort(datePart(lastPast.start))) : undefined}>
            <Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>

          <Hint>
            {futureLessons > 0 ? t.endStudies.removesFuture : t.endStudies.noFuture}
          </Hint>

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
              <Button
                size="sm"
                className="bg-white! dark:bg-emerald-900!"
                onClick={() => {
                  close()
                  setTimeout(onRefund, 230)
                }}
              >
                {t.endStudies.refund}
              </Button>
            </div>
          )}

          <button
            type="button"
            aria-pressed={archive}
            onClick={() => setArchive(!archive)}
            className="flex w-full items-center gap-3 rounded-2xl bg-slate-50 p-3 text-left transition active:scale-[0.98] dark:bg-slate-800/60"
          >
            <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2 transition', archive ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 dark:border-slate-600')}>
              {archive && '✓'}
            </span>
            <span>
              <span className="block text-sm font-semibold">{t.endStudies.archive}</span>
              <span className="block text-xs text-muted">{t.endStudies.archiveText}</span>
            </span>
          </button>

          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={!end}
            onClick={() => {
              finish()
              close()
              if (archive) setTimeout(onArchived, 230)
            }}
          >
            {t.endStudies.button}
          </Button>
        </div>
      )}
    </Sheet>
  )
}

/** "The student is back": choose the return date and optionally restore the previous weekly slots. */
export function ResumeSheet({ student: saved, onClose }: { student: Student; onClose: () => void }) {
  const { data, store } = useData()
  const student = settleEnd(data, saved, today())
  const slots = previousSlots(data, student)
  const [date, setDate] = useState(today())
  const [restore, setRestore] = useState(slots.length > 0)

  return (
    <Sheet title={t.endStudies.resumeTitle} subtitle={student.name} onClose={onClose}>
      {(close) => (
        <div className="space-y-5">
          <Field label={t.endStudies.resumeFrom}>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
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
            <p className="text-sm text-muted">{t.endStudies.addDaysLater}</p>
          )}
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={!date}
            onClick={() => {
              const plan = planResume(data, student, date, restore)
              for (const s of plan.close) void store.put('schedules', s)
              for (const s of plan.create) void store.put('schedules', { ...s, id: newId() })
              void store.put('students', plan.student)
              toast(restore && slots.length ? t.endStudies.resumed(formatDayShort(date)) : t.endStudies.resumedNoSlots)
              close()
            }}
          >
            {t.endStudies.resume}
          </Button>
        </div>
      )}
    </Sheet>
  )
}
