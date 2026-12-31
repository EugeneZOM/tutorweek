import { breakEmoji } from '../domain/breakEmoji'
import { useMemo, useRef, useState } from 'react'
import { useData } from '../data/useData'
import { chargedBy, lessonsKeptUnderBreak, lessonsReleased, lessonsUnderBreak, withBreakChange } from '../domain/studies'
import { newId } from '../data/store'
import { EARLIEST_START, addDays, datePart, formatRange, today } from '../domain/dates'
import { getOccurrences } from '../domain/occurrences'
import type { Break } from '../domain/types'
import { reasonLabel, t } from '../i18n'
import { chargeNote, confirmCharge } from './confirmCharge'
import { Rich } from '../ui/Rich'
import { confirmAction, cx, lessonsWord, toast } from '../ui/format'
import { IconChevronRight, IconTrash } from '../ui/icons'
import { Badge, Button, Card, Empty, Field, Fold, Hint, Warning, Input, Sheet, SheetAction, ShowMore } from '../ui/kit'
import { RowList } from '../ui/RowList'

const STUDENT_REASONS = ['Канікули', 'Від’їзд', 'Хвороба']
const MY_REASONS = ['Відпустка', 'Вихідні', 'Хвороба']

function breakState(b: Break, todayDate: string): 'now' | 'future' | 'past' {
  if (b.to < todayDate) return 'past'
  if (b.from > todayDate) return 'future'
  return 'now'
}

/** Current break of a student (own or the tutor's vacation), if any. */
function useCurrentBreak(studentId: string) {
  const { data } = useData()
  const t = today()
  return data.breaks.find((b) => (b.studentId === studentId || !b.studentId) && b.from <= t && t <= b.to)
}

export function BreakBadge({ studentId }: { studentId: string }) {
  const b = useCurrentBreak(studentId)
  if (!b) return null
  return (
    <Badge tone="indigo">
      {breakEmoji(b.reason)} {t.breaks.badge(b.studentId ? (b.reason ? reasonLabel(b.reason) : t.breaks.pauseLower) : t.breaks.yourVacationLower, formatRange(b.to, b.to))}
    </Badge>
  )
}

/** List of breaks for a student, or the tutor's own (studentId undefined). */
export function BreakList({ studentId, onEdit }: { studentId?: string; onEdit: (b: Break) => void }) {
  const { data } = useData()
  const [showPast, setShowPast] = useState(false)
  const now = today()
  const list = data.breaks.filter((b) => b.studentId === studentId).sort((a, b) => b.from.localeCompare(a.from))
  const active = list.filter((b) => breakState(b, now) !== 'past').reverse()
  const past = list.filter((b) => breakState(b, now) === 'past')

  if (list.length === 0) {
    return (
      <Empty>
        {studentId ? t.breaks.emptyStudent : t.breaks.emptyMine}
      </Empty>
    )
  }
  const row = (b: Break) => {
    const st = breakState(b, now)
    return (
      <button key={b.id} onClick={() => onEdit(b)} className="flex w-full items-center gap-3 px-4 py-3 text-left transition active:bg-slate-50 dark:active:bg-slate-800">
        <span className="text-2xl">{breakEmoji(b.reason)}</span>
        <span className="min-w-0 flex-1">
          <span className={cx('block font-semibold', st === 'past' && 'text-muted')}>{b.reason ? reasonLabel(b.reason) : t.common.pause}</span>
          <span className="text-xs text-muted">{formatRange(b.from, b.to)}</span>
        </span>
        {st === 'now' && <Badge tone="indigo">{t.breaks.now}</Badge>}
        {st === 'future' && <Badge>{t.breaks.planned}</Badge>}
        <IconChevronRight className="h-4 w-4 text-slate-300" />
      </button>
    )
  }
  return (
    <>
      {active.length > 0 ? (
        <Card className="p-0">
          <RowList items={active} className="divide-y divide-slate-100 dark:divide-slate-800">{row}</RowList>
          <Fold open={showPast} className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
            {past.map(row)}
          </Fold>
        </Card>
      ) : (
        <>
          <Empty>{studentId ? t.breaks.none : t.breaks.noneMine}</Empty>
          <Fold open={showPast}>
            <Card className="divide-y divide-slate-100 dark:divide-slate-800 p-0">{past.map(row)}</Card>
          </Fold>
        </>
      )}
      {past.length > 0 && <ShowMore open={showPast} onToggle={setShowPast} more={t.breaks.showPast(past.length)} less={t.breaks.hidePast} />}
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
  lessonId,
}: {
  studentId?: string
  existing?: Break
  defaultFrom?: string
  defaultTo?: string
  /** `changed` is false when the sheet was only dismissed */
  onClose: (changed: boolean) => void
  /** the lesson the sheet was opened from */
  lessonId?: string
}) {
  const { data, store, now } = useData()
  const forStudent = existing ? existing.studentId : studentId
  const student = data.students.find((s) => s.id === forStudent)
  const reasons = forStudent ? STUDENT_REASONS : MY_REASONS
  const [reason, setReason] = useState(existing?.reason ?? reasons[0])
  const [from, setFrom] = useState(existing?.from ?? defaultFrom ?? today())
  const [to, setTo] = useState(defaultTo ?? existing?.to ?? addDays(defaultFrom ?? today(), 6))
  const todayDate = datePart(now)
  const valid = from && to && from >= EARLIEST_START && from <= to

  const saved = useMemo(
    () => (valid ? lessonsUnderBreak(data, { studentId: forStudent, from, to }, existing, lessonId) : { drop: [], cancel: [] }),
    [data, from, to, forStudent, existing, lessonId, valid],
  )

  // how many scheduled lessons this break removes
  const scheduled = useMemo(() => {
    if (!valid) return 0
    const preview = { id: existing?.id ?? '__preview', studentId: forStudent, from, to }
    const others = data.breaks.filter((b) => b.id !== preview.id)
    const occ = getOccurrences({ ...data, breaks: [...others, preview] }, from, to, now)
    return occ.filter((o) => o.breakId === preview.id && (!forStudent || o.studentId === forStudent)).length
  }, [data, from, to, forStudent, existing, now, valid])
  const affected = scheduled + saved.drop.length + saved.cancel.length
  const kept = valid ? lessonsKeptUnderBreak(data, { studentId: forStudent, from, to }, existing, lessonId).length : 0

  const changed = useRef(false)

  const build = (patch: Partial<Break> = {}): Break => ({
    ...(existing ?? { id: newId() }),
    studentId: forStudent,
    from,
    to,
    reason: reason.trim() || undefined,
    ...patch,
  })

  const save = (b: Break) => {
    changed.current = true
    void store.put('breaks', b)
    release(b)
  }

  /** Lessons the pause had cancelled and no longer covers. */
  const release = (next?: Break) => {
    if (!existing) return
    for (const l of lessonsReleased(data, existing.id, next)) void store.put('lessons', l)
  }

  const isNow = existing && breakState(existing, todayDate) === 'now'

  return (
    <Sheet title={existing ? (reason ? reasonLabel(reason) : t.common.pause) : forStudent ? t.breaks.studentTitle : t.breaks.myTitle} subtitle={student?.name ?? (forStudent ? undefined : t.breaks.everyone)} onClose={() => onClose(changed.current)}>
      {(close) => (
        <div className="space-y-5">
          <Field label={t.breaks.reason}>
            <div className="flex flex-wrap gap-2">
              {reasons.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={reason === r}
                  onClick={() => setReason(r)}
                  className={cx(
                    'flex min-h-10 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-all active:scale-95',
                    reason === r ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30' : 'bg-slate-100 dark:bg-slate-800',
                  )}
                >
                  {breakEmoji(r)} {reasonLabel(r)}
                </button>
              ))}
            </div>
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t.breaks.from}>
              <Input type="date" min={EARLIEST_START} value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label={t.breaks.to}>
              <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
            </Field>
          </div>
          {valid ? (
            <>
              <Hint>
                {affected > 0 ? <Rich text={(forStudent ? t.breaks.affected : t.breaks.affectedAll)(lessonsWord(affected))} /> : t.breaks.noLessons}{' '}
                {forStudent ? t.breaks.returnHint : t.breaks.plansHint}
              </Hint>
              {kept > 0 && <Warning><Rich text={t.breaks.kept(kept)} /></Warning>}
            </>
          ) : (
            <p className="text-sm text-rose-700 dark:text-rose-400">{t.breaks.invalid}</p>
          )}

          <SheetAction>
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={!valid}
              onClick={async () => {
                const pause = build()
                // fewer days than before bring lessons back, some of them already past
                if (!(await confirmCharge(chargedBy(data, withBreakChange(data, existing, pause, saved), now)))) return
                save(pause)
                for (const id of saved.drop) void store.remove('lessons', id)
                for (const l of saved.cancel) void store.put('lessons', { ...l, pausedBy: pause.id })
                toast(existing ? t.common.saved : (forStudent ? t.breaks.added : t.breaks.vacationAdded)(formatRange(from, to)))
                close()
              }}
            >
              {existing ? t.common.save : forStudent ? t.breaks.add : t.common.add}
            </Button>
          </SheetAction>

          {existing && (
            <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              {isNow && (
                <Button
                  className="w-full"
                  onClick={async () => {
                    const next = existing.from >= todayDate ? undefined : build({ from: existing.from, to: addDays(todayDate, -1) })
                    if (!(await confirmCharge(chargedBy(data, withBreakChange(data, existing, next), now)))) return
                    if (next) save(next)
                    else {
                      changed.current = true
                      void store.remove('breaks', existing.id)
                      release()
                    }
                    toast(forStudent ? t.breaks.ended : t.breaks.vacationEnded)
                    close()
                  }}
                >
                  {forStudent ? t.breaks.endToday : t.breaks.endVacationToday}
                </Button>
              )}
              <Button
                variant="danger"
                size="sm"
                className="w-full"
                onClick={async () => {
                  const note = chargeNote(chargedBy(data, withBreakChange(data, existing, undefined), now))
                  const ok = await confirmAction({
                    title: forStudent ? t.breaks.deleteTitle : t.breaks.deleteVacationTitle,
                    message: [t.breaks.deleteText(formatRange(existing.from, existing.to)), note].filter(Boolean).join(' '),
                    confirmLabel: t.common.delete,
                    danger: true,
                  })
                  if (!ok) return
                  changed.current = true
                  void store.remove('breaks', existing.id)
                  release()
                  toast(forStudent ? t.breaks.deleted : t.breaks.vacationDeleted)
                  close()
                }}
              >
                <IconTrash className="h-4 w-4" /> {forStudent ? t.breaks.delete : t.breaks.deleteVacation}
              </Button>
            </div>
          )}
        </div>
      )}
    </Sheet>
  )
}
