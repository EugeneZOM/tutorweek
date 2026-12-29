import { breakEmoji } from '../domain/breakEmoji'
import { TrialTag } from './TrialTag'
import { useMemo, useState, type ReactNode } from 'react'
import { useData } from '../data/useData'
import { newId } from '../data/store'
import { addDays, addMinutes, combine, datePart, formatDayLong, formatDayMedium, formatDayShort, formatRange, timePart } from '../domain/dates'
import { findOverlaps, getOccurrences, priceAt, type Occurrence } from '../domain/occurrences'
import type { Break, Lesson, LessonStatus } from '../domain/types'
import { confirmAction, cx, fmtMoney, toast } from '../ui/format'
import { IconBan, IconCheck, IconClock, IconTrash, IconUndo, IconUserX } from '../ui/icons'
import { Avatar, Badge, Button, Field, Hint, Input, MoneyInput, Segmented, Sheet, Warning } from '../ui/kit'
import { DurationPicker } from './common'
import { BreakSheet } from './breaks'
import { SubjectBadge, SubjectPicker } from './subjects'

function useOverlapWarning(id: string, date: string, time: string, duration: number) {
  const { data, now } = useData()
  return useMemo(() => {
    if (!date || !time) return []
    const start = combine(date, time)
    const day = getOccurrences(data, date, date, now)
    const names = new Map(data.students.map((s) => [s.id, s.name]))
    return findOverlaps(day, { id, start, end: addMinutes(start, duration) }).map(
      (o) => `${timePart(o.start)} — ${names.get(o.studentId) ?? ''}`,
    )
  }, [data, now, id, date, time, duration])
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const STATUS_TILES: { status: LessonStatus; label: string; hint: string; icon: ReactNode; on: string }[] = [
  { status: 'done', label: 'Проведено', hint: 'заняття відбулося', icon: <IconCheck className="h-5 w-5" />, on: 'bg-emerald-500 text-white shadow-emerald-500/30' },
  { status: 'planned', label: 'Заплановано', hint: 'ще попереду', icon: <IconClock className="h-5 w-5" />, on: 'bg-indigo-500 text-white shadow-indigo-500/30' },
  { status: 'cancelled', label: 'Скасовано', hint: 'відмінили заздалегідь', icon: <IconBan className="h-5 w-5" />, on: 'bg-slate-600 text-white shadow-slate-500/30' },
  { status: 'missed', label: 'Пропуск', hint: 'учень не прийшов', icon: <IconUserX className="h-5 w-5" />, on: 'bg-amber-500 text-white shadow-amber-500/30' },
]

const STATUS_TOAST: Record<LessonStatus, string> = {
  done: 'Позначено як проведене',
  planned: 'Позначено як заплановане',
  cancelled: 'Заняття скасовано',
  missed: 'Позначено пропуск',
}

export function LessonSheet({ occurrence: o, onClose }: { occurrence: Occurrence; onClose: () => void }) {
  const { data, ledger, store, now } = useData()
  const student = data.students.find((s) => s.id === o.studentId)
  const [date, setDate] = useState(datePart(o.start))
  const [time, setTime] = useState(timePart(o.start))
  const [duration, setDuration] = useState(o.duration)
  const [price, setPrice] = useState(String(o.price))
  const [note, setNote] = useState(o.note ?? '')
  const [subjectId, setSubjectId] = useState(o.subjectId)
  const [showMore, setShowMore] = useState(false)
  const overlaps = useOverlapWarning(o.id, date, time, duration)
  const alloc = ledger.byStudent.get(o.studentId)?.balance.allocations.get(o.id)
  const forecast = ledger.byStudent.get(o.studentId)?.forecast.get(o.id)

  const newStart = combine(date, time)
  const moved = newStart !== o.start
  const changed =
    moved || duration !== o.duration || Number(price) !== o.price || note.trim() !== (o.note ?? '') || subjectId !== o.subjectId
  const scheduleSubject = data.schedules.find((s) => s.id === o.scheduleId)?.subjectId
  const past = o.end <= now

  const build = (patch: Partial<Lesson>): Lesson => {
    const defaultPrice = priceAt(student, date)
    return {
      id: o.id,
      studentId: o.studentId,
      scheduleId: o.scheduleId,
      plannedStart: o.plannedStart,
      start: newStart,
      duration,
      status: o.status,
      price: Number(price) !== defaultPrice ? Number(price) : undefined,
      note: note.trim() || undefined,
      // store only when it differs from the schedule's subject
      subjectId: subjectId !== scheduleSubject ? subjectId : undefined,
      chargeMissed: o.status === 'missed' && o.charged ? true : undefined,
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
      .sort((a, b) => b.to.localeCompare(a.to))[0]
    setBreakSheet(recent ? { existing: recent, from: recent.from, to: d } : { from: d, to: addDays(d, 6) })
  }
  const isFutureMove = newStart > now

  return (
    <Sheet
      title={
        <span className="flex items-center gap-3">
          {student && <Avatar name={student.name} size={40} />}
          <span className="truncate">{student?.name ?? 'Заняття'} <TrialTag studentId={student?.id} /></span>
        </span>
      }
      onClose={onClose}
    >
      {(close) => (
        <div className="space-y-6">
          <div className="space-y-2">
            <div className="text-[15px] text-slate-600 dark:text-slate-300">
              {cap(formatDayLong(datePart(o.start)))}, {timePart(o.start)}–{timePart(o.end)}
              {o.moved && o.plannedStart && <span className="text-slate-400"> · за розкладом було {timePart(o.plannedStart)}</span>}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <SubjectBadge subjectId={o.subjectId} />
              {alloc && alloc.unpaid > 0 && <Badge tone="red">не оплачено · {fmtMoney(alloc.unpaid)}</Badge>}
              {alloc && alloc.unpaid === 0 && <Badge tone="green">✓ {alloc.packageId ? 'оплачено з пакета' : 'оплачено'}</Badge>}
              {!alloc && forecast && forecast.unpaid === 0 && o.effectiveStatus === 'planned' && <Badge tone="green">✓ оплачено наперед</Badge>}
              {!alloc?.packageId && <Badge>{fmtMoney(o.price)}</Badge>}
            </div>
          </div>

          {autoDone && (
            <Hint>
              Час заняття вже минув, тому воно <b>автоматично вважається проведеним</b>. Якщо заняття не було — позначте «Скасовано» або «Пропуск».
            </Hint>
          )}

          <section className="space-y-2.5">
            <h3 className="text-[15px] font-bold">{past ? 'Як пройшло заняття?' : 'Статус заняття'}</h3>
            <div className="grid grid-cols-2 gap-2">
              {STATUS_TILES.map((t) => {
                const on = o.effectiveStatus === t.status
                return (
                  <button
                    key={t.status}
                    onClick={() => {
                      if (on) return
                      void store.put('lessons', build({ status: t.status, start: o.start, duration: o.duration, chargeMissed: undefined }))
                      toast(STATUS_TOAST[t.status])
                      close()
                    }}
                    className={cx(
                      'flex items-center gap-2.5 rounded-2xl p-3 text-left transition-all duration-200 active:scale-[0.97]',
                      on ? cx('shadow-lg', t.on) : 'bg-slate-100 dark:bg-slate-800',
                    )}
                  >
                    <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', on ? 'bg-white/20' : 'bg-white text-slate-500 dark:bg-slate-700 dark:text-slate-300')}>
                      {t.icon}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm leading-tight font-semibold">{t.label}</span>
                      <span className={cx('block text-xs leading-tight', on ? 'text-white/80' : 'text-slate-500 dark:text-slate-400')}>{t.hint}</span>
                    </span>
                  </button>
                )
              })}
            </div>
            {o.effectiveStatus === 'missed' ? (
              <button
                type="button"
                onClick={() => {
                  const next = !(o.status === 'missed' && o.charged)
                  void store.put('lessons', build({ status: 'missed', start: o.start, duration: o.duration, chargeMissed: next || undefined }))
                  toast(next ? 'Пропуск буде оплачено' : 'Пропуск без оплати')
                  close()
                }}
                className="flex w-full animate-fade-in items-center gap-3 rounded-2xl bg-amber-50 p-3 text-left transition active:scale-[0.98] dark:bg-amber-950/40"
              >
                <span className="text-xl">💰</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">Пропуск оплачується</span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400">Якщо учень не попередив — заняття оплачується, як проведене.</span>
                </span>
                <span className={cx('relative h-7 w-12 shrink-0 rounded-full transition-colors duration-300', (o.status === 'missed' && o.charged) ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-600')}>
                  <span className={cx('absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform duration-300 ease-(--ease-spring)', (o.status === 'missed' && o.charged) && 'translate-x-5')} />
                </span>
              </button>
            ) : (
              <p className="px-1 text-xs text-slate-500 dark:text-slate-400">Скасовані заняття і пропуски не потрібно оплачувати (пропуск можна зробити платним).</p>
            )}
          </section>

          <section className="space-y-3">
            <h3 className="text-[15px] font-bold">Перенести на інший час</h3>
            <div className="grid grid-cols-4 gap-2">
              {[-60, -30, 30, 60].map((m) => (
                <Button
                  key={m}
                  size="sm"
                  onClick={() => {
                    const next = addMinutes(newStart, m)
                    setDate(datePart(next))
                    setTime(timePart(next))
                  }}
                >
                  {m > 0 ? '+' : '−'}
                  {Math.abs(m) === 60 ? '1 год' : '30 хв'}
                </Button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="День">
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <Field label="Початок">
                <Input type="time" value={time} step={300} onChange={(e) => setTime(e.target.value)} />
              </Field>
            </div>
            {overlaps.length > 0 && <Warning>⚠️ У цей час уже є заняття: {overlaps.join(', ')}</Warning>}
          </section>

          <section className="space-y-3">
            <button className="text-[15px] font-bold text-indigo-600 dark:text-indigo-400" onClick={() => setShowMore(!showMore)}>
              {showMore ? '− Сховати деталі' : '+ Предмет, тривалість, ціна, нотатка'}
            </button>
            {showMore && (
              <div className="animate-fade-in space-y-3">
                <Field label="Предмет цього заняття">
                  <SubjectPicker value={subjectId} onChange={setSubjectId} />
                </Field>
                <Field label="Тривалість">
                  <DurationPicker value={duration} onChange={setDuration} />
                </Field>
                <Field label="Ціна цього заняття, ₴" hint="Змінюйте, лише якщо це заняття коштує інакше, ніж зазвичай.">
                  <MoneyInput value={price} onValue={setPrice} />
                </Field>
                <Field label="Нотатка">
                  <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Напр.: пройшли дроби" />
                </Field>
              </div>
            )}
          </section>

          {changed && (
            <Button
              variant="primary"
              size="lg"
              className="w-full animate-fade-up"
              disabled={!date || !time || duration <= 0 || price.trim() === ''}
              onClick={() => {
                // moving a past "auto-done" lesson into the future makes it planned again
                const status = moved && isFutureMove && o.status === 'done' ? 'planned' : o.status
                void store.put('lessons', build({ status }))
                toast(moved ? `Перенесено на ${datePart(newStart) === datePart(o.start) ? '' : formatDayMedium(date) + ', '}${time}` : 'Зміни збережено')
                close()
              }}
            >
              {moved ? `Перенести на ${datePart(newStart) === datePart(o.start) ? '' : formatDayMedium(date) + ', '}${time}` : 'Зберегти зміни'}
            </Button>
          )}

          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            {o.scheduleId && (
              <Button variant="ghost" size="sm" onClick={stillAway}>
                🏖️ Учень на канікулах / у від’їзді
              </Button>
            )}
            {o.scheduleId && o.stored && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  void store.remove('lessons', o.id)
                  toast('Повернуто як у розкладі')
                  close()
                }}
              >
                <IconUndo className="h-4 w-4" /> Повернути як у розкладі
              </Button>
            )}
            {!o.scheduleId && (
              <Button
                variant="danger"
                size="sm"
                onClick={async () => {
                  const ok = await confirmAction({
                    title: 'Видалити заняття?',
                    message: 'Це додаткове заняття зникне з розкладу. Якщо воно просто не відбулося — краще позначте «Скасовано».',
                    confirmLabel: 'Видалити',
                    danger: true,
                  })
                  if (!ok) return
                  void store.remove('lessons', o.id)
                  toast('Заняття видалено')
                  close()
                }}
              >
                <IconTrash className="h-4 w-4" /> Видалити заняття
              </Button>
            )}
          </div>
          {breakSheet && (
            <BreakSheet
              studentId={o.studentId}
              existing={breakSheet.existing}
              defaultFrom={breakSheet.from}
              defaultTo={breakSheet.to}
              onSaved={() => {
                // an untouched saved lesson would override the break — drop it so the pause applies
                if (o.stored && !o.moved && (o.status === 'planned' || o.status === 'done')) void store.remove('lessons', o.id)
              }}
              onClose={() => {
                setBreakSheet(null)
                close()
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
          <span className="truncate">{student?.name ?? 'Заняття'} <TrialTag studentId={student?.id} /></span>
        </span>
      }
      onClose={onClose}
    >
      {(close) => (
        <div className="space-y-5">
          <div className="rounded-3xl bg-linear-to-br from-sky-400 to-cyan-500 p-5 text-white shadow-lg shadow-sky-500/25">
            <div className="text-3xl">{breakEmoji(brk?.reason)}</div>
            <div className="mt-2 text-lg font-bold">{own ? (brk?.reason ?? 'Пауза') : `У вас ${(brk?.reason ?? 'відпустка').toLowerCase()}`}</div>
            {brk && <div className="text-sm text-white/85">{formatRange(brk.from, brk.to)}</div>}
          </div>
          <p className="text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
            Заняття {formatDayShort(d)} о {timePart(o.start)} не відбудеться і <b>не рахується</b> ні в оплатах, ні в заробітку.
          </p>
          <div className="space-y-2">
            <Button
              variant="primary"
              className="w-full"
              onClick={() => {
                void store.put('lessons', {
                  id: o.id,
                  studentId: o.studentId,
                  scheduleId: o.scheduleId,
                  plannedStart: o.plannedStart,
                  start: o.start,
                  duration: o.duration,
                  status: o.end <= now ? 'done' : 'planned',
                } satisfies Lesson)
                toast('Заняття повернуто в розклад')
                close()
              }}
            >
              Це заняття все ж відбудеться
            </Button>
            {brk && brk.from < d && (
              <Button
                className="w-full"
                onClick={() => {
                  void store.put('breaks', { ...brk, to: addDays(d, -1) })
                  toast(own ? `Повернувся раніше: заняття з ${formatDayMedium(d)} знову в розкладі` : 'Відпустку скорочено')
                  close()
                }}
              >
                {own ? 'Повернувся раніше, з цього дня' : 'Завершити відпустку перед цим днем'}
              </Button>
            )}
            {brk && (
              <Button variant="ghost" size="sm" className="w-full" onClick={() => setEditing(true)}>
                Змінити дати паузи
              </Button>
            )}
          </div>
          {editing && brk && (
            <BreakSheet
              existing={brk}
              onClose={() => {
                setEditing(false)
                close()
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
  const students = data.students.filter((s) => !s.archived).sort((a, b) => a.name.localeCompare(b.name, 'uk'))
  const [studentId, setStudentId] = useState(students.length === 1 ? students[0].id : '')
  const defaultSubject = (sid: string) => data.schedules.find((s) => s.studentId === sid && s.subjectId)?.subjectId
  const [subjectId, setSubjectId] = useState<string | undefined>(defaultSubject(studentId))
  const [date, setDate] = useState(initialDate)
  const [time, setTime] = useState('16:00')
  const [duration, setDuration] = useState(60)
  const start = combine(date, time)
  const [kind, setKind] = useState<'planned' | 'done'>(initialDate < datePart(now) ? 'done' : 'planned')
  const overlaps = useOverlapWarning('', date, time, duration)

  return (
    <Sheet title="Додаткове заняття" subtitle="Поза звичайним щотижневим розкладом" onClose={onClose}>
      {(close) => (
        <div className="space-y-5">
          <Field label="З ким заняття?">
            <div className="flex flex-wrap gap-2">
              {students.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setStudentId(s.id)
                    setSubjectId(defaultSubject(s.id))
                  }}
                  className={cx(
                    'flex min-h-11 items-center gap-2 rounded-full py-1 pr-4 pl-1 text-sm font-semibold transition-all active:scale-95',
                    studentId === s.id ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30' : 'bg-slate-100 dark:bg-slate-800',
                  )}
                >
                  <Avatar name={s.name} size={32} />
                  {s.name}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Предмет">
            <SubjectPicker value={subjectId} onChange={setSubjectId} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="День">
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="Початок">
              <Input type="time" value={time} step={300} onChange={(e) => setTime(e.target.value)} />
            </Field>
          </div>
          <Field label="Тривалість">
            <DurationPicker value={duration} onChange={setDuration} />
          </Field>
          {start <= now && (
            <Field label="Заняття вже відбулося?">
              <Segmented
                value={kind}
                onChange={setKind}
                options={[
                  { value: 'done', label: 'Так, проведено' },
                  { value: 'planned', label: 'Ні, ще буде' },
                ]}
              />
            </Field>
          )}
          {overlaps.length > 0 && <Warning>⚠️ У цей час уже є заняття: {overlaps.join(', ')}</Warning>}
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={!studentId || !date || !time || duration <= 0}
            onClick={() => {
              void store.put('lessons', {
                id: newId(),
                studentId,
                start,
                duration,
                status: start <= now ? kind : 'planned',
                subjectId,
              } satisfies Lesson)
              toast('Заняття додано')
              close()
            }}
          >
            {studentId ? 'Додати заняття' : 'Оберіть учня'}
          </Button>
        </div>
      )}
    </Sheet>
  )
}
