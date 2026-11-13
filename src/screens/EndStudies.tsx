import { useMemo, useState } from 'react'
import { useData } from '../data/DataContext'
import { datePart, formatDayShort, today } from '../domain/dates'
import { lessonSpan } from '../domain/occurrences'
import type { Student } from '../domain/types'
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
  const t = today()
  const lastPast = useMemo(() => {
    const past = (sl?.occurrences ?? []).filter((o) => o.start <= now)
    return lessonSpan(past).last
  }, [sl, now])
  const [end, setEnd] = useState(lastPast ? datePart(lastPast.start) : t)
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
    void store.put('students', { ...student, endedAt: end, archived: archive })
    toast(archive ? 'Навчання завершено, учня перенесено в архів' : 'Навчання завершено')
  }

  return (
    <Sheet title="Завершити навчання" subtitle={student.name} onClose={onClose}>
      {(close) => (
        <div className="space-y-5">
          <Field label="Останнє заняття" hint={lastPast ? `Останнє за розкладом, що вже минуло: ${formatDayShort(datePart(lastPast.start))}.` : undefined}>
            <Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>

          <Hint>
            {futureLessons > 0 ? 'Усі заняття за розкладом після цього дня зникнуть.' : 'Після цього дня заняття за розкладом не з’являтимуться.'} Історія
            занять, оплати й нотатки залишаться.
          </Hint>

          {b && b.debtAmount > 0 && (
            <Warning>
              ⚠️ Учень ще винен <b>{fmtMoney(b.debtAmount)}</b> за {lessonsWord(b.debtCount)}. Борг залишиться у списку «Хто винен», доки його не оплатять.
            </Warning>
          )}
          {prepaid && b && (
            <div className="space-y-2 rounded-2xl bg-emerald-50 p-3.5 text-[13px] leading-relaxed text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
              <div>
                Залишилась передоплата:{' '}
                <b>{[b.packageLeft ? `пакет — ${lessonsWord(b.packageLeft)}` : '', b.moneyLeft ? fmtMoney(b.moneyLeft) : ''].filter(Boolean).join(', ')}</b>. Якщо
                повертаєте гроші — оформіть повернення.
              </div>
              <Button
                size="sm"
                className="bg-white! dark:bg-emerald-900!"
                onClick={() => {
                  close()
                  setTimeout(onRefund, 230)
                }}
              >
                Оформити повернення
              </Button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setArchive(!archive)}
            className="flex w-full items-center gap-3 rounded-2xl bg-slate-50 p-3 text-left transition active:scale-[0.98] dark:bg-slate-800/60"
          >
            <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2 transition', archive ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 dark:border-slate-600')}>
              {archive && '✓'}
            </span>
            <span>
              <span className="block text-sm font-semibold">Сховати в архів</span>
              <span className="block text-xs text-slate-500">Учень зникне зі списку; знайти можна в «Архіві»</span>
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
            👋 Завершити навчання
          </Button>
        </div>
      )}
    </Sheet>
  )
}
