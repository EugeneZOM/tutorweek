import { useMemo, useState } from 'react'
import { useData } from '../data/DataContext'
import { newId } from '../data/store'
import { addDays, datePart, formatRange, today } from '../domain/dates'
import { getOccurrences } from '../domain/occurrences'
import type { Break } from '../domain/types'
import { confirmAction, cx, lessonsWord, toast } from '../ui/format'
import { IconChevronRight, IconTrash } from '../ui/icons'
import { Badge, Button, Card, Empty, Field, Hint, Input, Sheet } from '../ui/kit'

export const STUDENT_REASONS = ['Канікули', 'Від’їзд', 'Хвороба']
export const MY_REASONS = ['Відпустка', 'Вихідні', 'Хвороба']

export function breakState(b: Break, todayDate: string): 'now' | 'future' | 'past' {
  if (b.to < todayDate) return 'past'
  if (b.from > todayDate) return 'future'
  return 'now'
}

export function breakEmoji(reason?: string) {
  if (!reason) return '⏸️'
  const r = reason.toLowerCase()
  if (r.includes('канікул') || r.includes('відпуст')) return '🏖️'
  if (r.includes('від’їзд') || r.includes("від'їзд")) return '✈️'
  if (r.includes('хвор')) return '🤒'
  return '⏸️'
}

/** Current break of a student (own or the tutor's vacation), if any. */
export function useCurrentBreak(studentId: string) {
  const { data } = useData()
  const t = today()
  return data.breaks.find((b) => (b.studentId === studentId || !b.studentId) && b.from <= t && t <= b.to)
}

export function BreakBadge({ studentId }: { studentId: string }) {
  const b = useCurrentBreak(studentId)
  if (!b) return null
  return (
    <Badge tone="indigo">
      {breakEmoji(b.reason)} {b.studentId ? (b.reason ?? 'пауза').toLowerCase() : 'ваша відпустка'} до {formatRange(b.to, b.to)}
    </Badge>
  )
}

/** List of breaks for a student, or the tutor's own (studentId undefined). */
export function BreakList({ studentId, onEdit }: { studentId?: string; onEdit: (b: Break) => void }) {
  const { data } = useData()
  const [showPast, setShowPast] = useState(false)
  const t = today()
  const list = data.breaks.filter((b) => b.studentId === studentId).sort((a, b) => b.from.localeCompare(a.from))
  const active = list.filter((b) => breakState(b, t) !== 'past').reverse()
  const past = list.filter((b) => breakState(b, t) === 'past')
  const shown = showPast ? [...active, ...past] : active

  if (list.length === 0) {
    return (
      <Empty>
        {studentId
          ? 'Якщо учень їде на канікули чи хворіє — додайте паузу, і заняття в ці дні не плануватимуться.'
          : 'Додайте свою відпустку — і заняття з усіма учнями в ці дні не плануватимуться.'}
      </Empty>
    )
  }
  return (
    <>
      {shown.length > 0 ? (
        <Card className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
          {shown.map((b) => {
            const st = breakState(b, t)
            return (
              <button key={b.id} onClick={() => onEdit(b)} className="flex w-full items-center gap-3 px-4 py-3 text-left transition active:bg-slate-50 dark:active:bg-slate-800">
                <span className="text-2xl">{breakEmoji(b.reason)}</span>
                <span className="min-w-0 flex-1">
                  <span className={cx('block font-semibold', st === 'past' && 'text-slate-400')}>{b.reason ?? 'Пауза'}</span>
                  <span className="text-xs text-slate-500">{formatRange(b.from, b.to)}</span>
                </span>
                {st === 'now' && <Badge tone="indigo">зараз</Badge>}
                {st === 'future' && <Badge>заплановано</Badge>}
                <IconChevronRight className="h-4 w-4 text-slate-300" />
              </button>
            )
          })}
        </Card>
      ) : (
        <Empty>Зараз немає запланованих пауз</Empty>
      )}
      {past.length > 0 && !showPast && (
        <button className="w-full py-1 text-sm font-medium text-indigo-600" onClick={() => setShowPast(true)}>
          Показати минулі ({past.length})
        </button>
      )}
    </>
  )
}

/**
 * Create / edit a break. `studentId` undefined = the tutor's own vacation.
 * When created from a lesson ("still on holidays"), pass defaults.
 */
export function BreakSheet({
  studentId,
  existing,
  defaultFrom,
  defaultTo,
  onClose,
  onSaved,
}: {
  studentId?: string
  existing?: Break
  defaultFrom?: string
  defaultTo?: string
  onClose: () => void
  onSaved?: () => void
}) {
  const { data, store, now } = useData()
  const forStudent = existing ? existing.studentId : studentId
  const student = data.students.find((s) => s.id === forStudent)
  const reasons = forStudent ? STUDENT_REASONS : MY_REASONS
  const [reason, setReason] = useState(existing?.reason ?? reasons[0])
  const [from, setFrom] = useState(existing?.from ?? defaultFrom ?? today())
  const [to, setTo] = useState(defaultTo ?? existing?.to ?? addDays(defaultFrom ?? today(), 6))
  const t = datePart(now)
  const valid = from && to && from <= to

  // how many scheduled lessons this break removes
  const affected = useMemo(() => {
    if (!valid) return 0
    const preview = { id: existing?.id ?? '__preview', studentId: forStudent, from, to }
    const others = data.breaks.filter((b) => b.id !== preview.id)
    const occ = getOccurrences({ ...data, breaks: [...others, preview] }, from, to, now)
    return occ.filter((o) => o.breakId === preview.id && (!forStudent || o.studentId === forStudent)).length
  }, [data, from, to, forStudent, existing, now, valid])

  const save = (patch: Partial<Break> = {}) => {
    const b: Break = { ...(existing ?? { id: newId() }), studentId: forStudent, from, to, reason: reason.trim() || undefined, ...patch }
    void store.put('breaks', b)
  }

  const isNow = existing && breakState(existing, t) === 'now'

  return (
    <Sheet title={existing ? (reason || 'Пауза') : forStudent ? 'Канікули або пауза' : 'Моя відпустка'} subtitle={student?.name ?? (forStudent ? undefined : 'Для всіх учнів')} onClose={onClose}>
      {(close) => (
        <div className="space-y-5">
          <Field label="Причина">
            <div className="flex flex-wrap gap-2">
              {reasons.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  className={cx(
                    'flex min-h-10 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-all active:scale-95',
                    reason === r ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30' : 'bg-slate-100 dark:bg-slate-800',
                  )}
                >
                  {breakEmoji(r)} {r}
                </button>
              ))}
            </div>
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="З якого дня">
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="По який день">
              <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
            </Field>
          </div>
          {valid ? (
            <Hint>
              {affected > 0 ? (
                <>
                  У цей період не буде <b>{lessonsWord(affected)}</b> {forStudent ? '' : 'з усіма учнями '}за розкладом. Вони не рахуватимуться ні в оплатах, ні в заробітку.
                </>
              ) : (
                'За розкладом у ці дні занять немає.'
              )}{' '}
              {forStudent ? 'Якщо учень повернеться раніше чи пізніше — дати можна змінити.' : 'Якщо плани зміняться — дати можна змінити.'}
            </Hint>
          ) : (
            <p className="text-sm text-rose-600">Кінець паузи не може бути раніше за початок.</p>
          )}

          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={!valid}
            onClick={() => {
              save()
              onSaved?.()
              toast(existing ? 'Збережено' : `Пауза ${formatRange(from, to)} додана`)
              close()
            }}
          >
            {existing ? 'Зберегти' : 'Додати паузу'}
          </Button>

          {existing && (
            <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              {isNow && (
                <Button
                  className="w-full"
                  onClick={() => {
                    if (existing.from >= t) void store.remove('breaks', existing.id)
                    else save({ to: addDays(t, -1) })
                    toast(forStudent ? 'Пауза завершена — заняття знову в розкладі' : 'Відпустку завершено')
                    close()
                  }}
                >
                  {forStudent ? 'Повернувся раніше — завершити сьогодні' : 'Завершити відпустку сьогодні'}
                </Button>
              )}
              <Button
                variant="danger"
                size="sm"
                className="w-full"
                onClick={async () => {
                  const ok = await confirmAction({
                    title: 'Видалити паузу?',
                    message: `${formatRange(existing.from, existing.to)}: заняття в ці дні знову з’являться в розкладі.`,
                    confirmLabel: 'Видалити',
                    danger: true,
                  })
                  if (!ok) return
                  void store.remove('breaks', existing.id)
                  toast('Паузу видалено')
                  close()
                }}
              >
                <IconTrash className="h-4 w-4" /> Видалити паузу
              </Button>
            </div>
          )}
        </div>
      )}
    </Sheet>
  )
}
