import { isCurrentSlot, studentSubjects } from './studentUtils'
import { NameLine } from './TrialTag'
import { useState } from 'react'
import { chargedBy, slotConflicts } from '../domain/studies'
import { confirmCharge } from './confirmCharge'
import { useData } from '../data/useData'
import { newId } from '../data/store'
import { isPriced, type StudentBalance } from '../domain/billing'
import { addDays, datePart, formatDayShort, today, weekdayShort, EARLIEST_START } from '../domain/dates'
import { currentPrice, lessonSpan } from '../domain/occurrences'
import type { Contact, Schedule, Student } from '../domain/types'
import { t } from '../i18n'
import { Rich } from '../ui/Rich'
import { fmtMoney, lessonsWord, toast } from '../ui/format'
import { IconChevronRight, IconNote, IconPlus, IconUsers } from '../ui/icons'
import { NotesView } from './notes'
import { Avatar, Badge, Button, Card, Empty, Field, Hint, Input, MoneyInput, Sheet, SheetAction, Warning } from '../ui/kit'
import { expectMoment } from '../ui/moments'
import { DurationPicker, WeekdayPicker } from './common'
import { StudentDetail } from './StudentDetail'
import { SubjectBadge, SubjectPicker } from './subjects'
import { BreakBadge } from './breaks'

/** Short, plain-language balance badge for lists. */
export function BalanceLine({ b, price }: { b: StudentBalance | undefined; price: number }) {
  if (!b) return null
  if (b.debtAmount > 0) return <Badge tone="red">{t.students.unpaid(lessonsWord(b.debtCount), fmtMoney(b.debtAmount))}</Badge>
  if (b.prepaidLessons > 0) return <Badge tone="green">{t.students.prepaid(lessonsWord(b.prepaidLessons))}</Badge>
  if (b.allocations.size === 0) return null // no lessons yet — nothing to pay for
  // nothing is counted without a price, so "all paid" would mislead
  return <Badge>{isPriced(b, price) ? t.students.allPaid : t.students.noPrice}</Badge>
}

/** "New" for the first two weeks, "starts on …" before the first lesson, "finished" after the end. */
function StageBadge({ student }: { student: Student }) {
  const { ledger } = useData()
  if (student.endedAt && student.endedAt <= today()) return <Badge>{t.students.finished}</Badge>
  const first = lessonSpan(ledger.byStudent.get(student.id)?.occurrences ?? []).first
  if (!first) return null
  const d = datePart(first.start)
  const now = today()
  if (d > now) return <Badge tone="indigo">{t.students.starts(formatDayShort(d))}</Badge>
  if (d >= addDays(now, -14)) return <Badge tone="indigo">{t.students.isNew}</Badge>
  return null
}

function scheduleSummary(schedules: Schedule[], studentId: string) {
  const d = today()
  const list = schedules
    .filter((s) => s.studentId === studentId && isCurrentSlot(s, d))
    .sort((a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time))
  if (list.length === 0) return t.students.noSchedule
  const sameTime = list.every((s) => s.time === list[0].time)
  return sameTime
    ? t.students.at(list.map((s) => weekdayShort(s.weekday)).join(', '), list[0].time)
    : list.map((s) => `${weekdayShort(s.weekday)} ${s.time}`).join(', ')
}

function contactFromText(text: string): Contact[] {
  const c = text.trim()
  if (!c) return []
  const contact: Contact = { id: newId(), role: 'Батьки' }
  if (c.startsWith('@')) contact.telegram = c.slice(1)
  else if (/^[+\d\s()-]{7,}$/.test(c)) contact.phone = c
  else contact.note = c
  return [contact]
}

export function StudentsView({
  openId,
  setOpenId,
  onAddStudent,
}: {
  openId: string | null
  setOpenId: (id: string | null) => void
  onAddStudent: () => void
}) {
  const { data, ledger } = useData()
  const [showArchived, setShowArchived] = useState(false)
  const [notesOpen, setNotesOpen] = useState(false)

  const list = data.students
    .filter((s) => s.archived === showArchived)
    .sort((a, b) => a.name.localeCompare(b.name, t.locale))
  const archivedCount = data.students.filter((s) => s.archived).length

  const open = openId ? data.students.find((s) => s.id === openId) : undefined
  if (open) return <StudentDetail key={open.id} student={open} onBack={() => setOpenId(null)} />
  if (notesOpen) return <NotesView onBack={() => setNotesOpen(false)} />

  return (
    <div className="space-y-5">
      <header className="flex animate-fade-up items-end justify-between px-1">
        <div>
          <div className="text-sm font-medium text-muted">
            {showArchived ? t.students.former : list.length ? t.students.count(list.length) : t.students.nobody}
          </div>
          <h1 className="text-[28px] leading-tight font-bold tracking-tight">{showArchived ? t.students.archive : t.students.title}</h1>
        </div>
        {!showArchived && (
          <div className="mb-1 flex gap-2">
            <Button size="sm" className="bg-white! shadow-sm ring-1 ring-slate-900/5 dark:bg-slate-800!" onClick={() => setNotesOpen(true)}>
              <IconNote className="h-4 w-4" /> {t.students.notes}
            </Button>
            <Button variant="primary" size="sm" onClick={onAddStudent}>
              <IconPlus className="h-4 w-4" /> {t.common.add}
            </Button>
          </div>
        )}
      </header>

      {list.length === 0 ? (
        <Empty
          icon={<IconUsers className="h-6 w-6" />}
          title={showArchived ? t.students.archiveEmpty : t.students.emptyTitle}
          action={
            !showArchived && (
              <Button variant="primary" onClick={onAddStudent}>
                <IconPlus className="h-5 w-5" /> {t.students.add}
              </Button>
            )
          }
        >
          {!showArchived && t.students.emptyText}
        </Empty>
      ) : (
        <div className="space-y-2.5">
          {list.map((s, i) => (
            <Card key={s.id} delay={i} onClick={() => setOpenId(s.id)}>
              <div className="flex items-center gap-3">
                <Avatar name={s.name} />
                <div className="min-w-0 flex-1">
                  <NameLine name={s.name} studentId={s.id} className="font-semibold" />
                  <div className="mt-0.5 truncate text-xs text-muted">{scheduleSummary(data.schedules, s.id)}</div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {studentSubjects(data.schedules, s.id).map((id) => (
                      <SubjectBadge key={id} subjectId={id} />
                    ))}
                    <StageBadge student={s} />
                    <BalanceLine b={ledger.byStudent.get(s.id)?.balance} price={currentPrice(s, today())} />
                    <BreakBadge studentId={s.id} />
                  </div>
                </div>
                <IconChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
              </div>
            </Card>
          ))}
        </div>
      )}

      {archivedCount > 0 && (
        <button className="w-full py-2 text-sm font-medium text-muted" onClick={() => setShowArchived(!showArchived)}>
          {showArchived ? t.students.backToActive : t.students.archiveCount(archivedCount)}
        </button>
      )}
    </div>
  )
}

export interface SlotDraft {
  weekday: number
  time: string
  duration: number
}

/** Pick weekdays, then time and duration for each. */
export function SlotsEditor({ slots, onChange }: { slots: SlotDraft[]; onChange: (s: SlotDraft[]) => void }) {
  const toggle = (d: number) => {
    if (slots.some((s) => s.weekday === d)) onChange(slots.filter((s) => s.weekday !== d))
    else {
      const last = slots[slots.length - 1]
      onChange([...slots, { weekday: d, time: last?.time ?? '16:00', duration: last?.duration ?? 60 }].sort((a, b) => a.weekday - b.weekday))
    }
  }
  const update = (d: number, patch: Partial<SlotDraft>) => onChange(slots.map((s) => (s.weekday === d ? { ...s, ...patch } : s)))

  return (
    <div className="space-y-3">
      <WeekdayPicker selected={slots.map((s) => s.weekday)} onToggle={toggle} />
      {slots.map((s) => (
        <div key={s.weekday} className="animate-fade-up space-y-3 rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/60">
          <div className="flex items-end gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-sm font-bold text-white">{weekdayShort(s.weekday)}</div>
            <div className="flex-1">
              <Field label={t.common.start}>
                <Input type="time" step={300} value={s.time} onChange={(e) => update(s.weekday, { time: e.target.value })} className="bg-white" />
              </Field>
            </div>
          </div>
          <DurationPicker value={s.duration} onChange={(duration) => update(s.weekday, { duration })} />
        </div>
      ))}
    </div>
  )
}

export function StudentForm({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const { data, store, now } = useData()
  const [name, setName] = useState('')
  const [contact, setContact] = useState('')
  const [birthday, setBirthday] = useState('')
  const [price, setPrice] = useState('')
  const [from, setFrom] = useState(today())
  const [slots, setSlots] = useState<SlotDraft[]>([])
  const [subjectId, setSubjectId] = useState<string | undefined>(undefined)

  const names = new Map(data.students.map((s) => [s.id, s.name]))
  const overlapping = [
    ...new Set(
      slots.flatMap((s) => slotConflicts(data, { studentId: '', weekday: s.weekday, time: s.time, duration: s.duration, from }).others).map((s) => `${s.time} — ${names.get(s.studentId) ?? ''}`),
    ),
  ]

  const save = async () => {
    const id = newId()
    const student: Student = {
      id,
      name: name.trim(),
      contacts: contactFromText(contact),
      birthday: birthday || undefined,
      prices: [{ from: '2000-01-01', amount: Number(price) || 0 }],
      archived: false,
    }
    const schedules: Schedule[] = slots.map((s) => ({ id: newId(), studentId: id, weekday: s.weekday, time: s.time, duration: s.duration, from, subjectId }))
    const after = { ...data, students: [...data.students, student], schedules: [...data.schedules, ...schedules] }
    if (!(await confirmCharge(chargedBy(data, after, now)))) return
    if (data.students.length === 0) expectMoment('first-student')
    void store.put('students', student)
    for (const s of schedules) void store.put('schedules', s)
    toast(t.students.added(student.name))
    return id
  }

  return (
    <Sheet title={t.students.newTitle} onClose={onClose}>
      {(close) => (
        <div className="space-y-5">
          <Field label={t.students.name}>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t.students.namePlaceholder} />
          </Field>
          <Field label={t.common.subject} hint={t.students.subjectHint}>
            <SubjectPicker value={subjectId} onChange={setSubjectId} />
          </Field>
          <Field label={t.students.price} hint={Number(price) > 0 ? undefined : t.students.noPriceHint}>
            <MoneyInput value={price} onValue={setPrice} placeholder={t.common.pricePlaceholder} />
          </Field>
          <Field label={t.students.birthday} hint={t.students.birthdayHint}>
            <Input type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} />
          </Field>
          <Field label={t.students.parentContact} hint={t.students.parentContactHint}>
            <Input value={contact} onChange={(e) => setContact(e.target.value)} placeholder={t.students.parentContactPlaceholder} />
          </Field>

          <div className="space-y-2.5">
            <div>
              <div className="text-[13px] font-semibold text-slate-600 dark:text-slate-300">{t.students.whichDays}</div>
              <div className="text-xs text-muted">{t.students.whichDaysHint}</div>
            </div>
            <SlotsEditor slots={slots} onChange={setSlots} />
          </div>

          {overlapping.length > 0 && <Warning>{t.student.slotOverlap(overlapping.join(', '))}</Warning>}

          {slots.length > 0 ? (
            <div className="space-y-2">
              <Field label={t.students.startFrom} hint={t.students.startFromHint}>
                <Input type="date" min={EARLIEST_START} value={from} onChange={(e) => setFrom(e.target.value)} />
              </Field>
              {from < today() && (
                <Warning>
                  <Rich text={from && from < EARLIEST_START ? t.student.badStart : t.students.pastWarning} />
                </Warning>
              )}
            </div>
          ) : (
            <Hint>{t.students.noScheduleHint}</Hint>
          )}

          <SheetAction>
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              onClick={async () => {
                const id = await save()
                if (!id) return
                close()
                setTimeout(() => onCreated(id), 220)
              }}
              disabled={!name.trim() || slots.some((s) => !s.time || s.duration <= 0) || (slots.length > 0 && (!from || from < EARLIEST_START))}
            >
              {name.trim() ? t.students.add : t.students.enterName}
            </Button>
          </SheetAction>
        </div>
      )}
    </Sheet>
  )
}
