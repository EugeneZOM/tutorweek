import { useState } from 'react'
import { useData } from '../data/DataContext'
import { newId } from '../data/store'
import type { StudentBalance } from '../domain/billing'
import { addDays, datePart, formatDayShort, today, weekdayShort } from '../domain/dates'
import { lessonSpan } from '../domain/occurrences'
import type { Contact, Schedule, Student } from '../domain/types'
import { fmtMoney, lessonsWord, toast } from '../ui/format'
import { IconChevronRight, IconNote, IconPlus, IconUsers } from '../ui/icons'
import { NotesView } from './notes'
import { Avatar, Badge, Button, Card, Empty, Field, Hint, Input, MoneyInput, Sheet, Warning } from '../ui/kit'
import { DurationPicker, WeekdayPicker } from './common'
import { StudentDetail } from './StudentDetail'
import { SubjectBadge, SubjectPicker } from './subjects'
import { BreakBadge } from './breaks'

/** Short, plain-language balance badge for lists. */
export function BalanceLine({ b }: { b: StudentBalance | undefined }) {
  if (!b) return null
  if (b.debtAmount > 0) return <Badge tone="red">не оплачено {lessonsWord(b.debtCount)} · {fmtMoney(b.debtAmount)}</Badge>
  if (b.prepaidLessons > 0) return <Badge tone="green">оплачено наперед: {lessonsWord(b.prepaidLessons)}</Badge>
  if (b.allocations.size === 0) return null // no lessons yet — nothing to pay for
  return <Badge>все оплачено ✓</Badge>
}

/** "New" for the first two weeks, "starts on …" before the first lesson, "finished" after the end. */
function StageBadge({ student }: { student: Student }) {
  const { ledger } = useData()
  if (student.endedAt) return <Badge>👋 навчання завершено</Badge>
  const first = lessonSpan(ledger.byStudent.get(student.id)?.occurrences ?? []).first
  if (!first) return null
  const d = datePart(first.start)
  const t = today()
  if (d > t) return <Badge tone="indigo">🌱 починає {formatDayShort(d)}</Badge>
  if (d >= addDays(t, -14)) return <Badge tone="indigo">🌱 новий</Badge>
  return null
}

export function scheduleSummary(schedules: Schedule[], studentId: string) {
  const d = today()
  const list = schedules
    .filter((s) => s.studentId === studentId && (!s.to || s.to >= d))
    .sort((a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time))
  if (list.length === 0) return 'без постійного розкладу'
  const sameTime = list.every((s) => s.time === list[0].time)
  return sameTime
    ? `${list.map((s) => weekdayShort(s.weekday)).join(', ')} о ${list[0].time}`
    : list.map((s) => `${weekdayShort(s.weekday)} ${s.time}`).join(', ')
}

/** Subjects of the student's active schedules. */
export function studentSubjects(schedules: Schedule[], studentId: string): string[] {
  const d = today()
  const ids = schedules.filter((s) => s.studentId === studentId && (!s.to || s.to >= d) && s.subjectId).map((s) => s.subjectId!)
  return [...new Set(ids)]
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

function studentsWord(n: number) {
  const m10 = n % 10
  const m100 = n % 100
  const w = m10 === 1 && m100 !== 11 ? 'учень' : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 'учні' : 'учнів'
  return `${n} ${w}`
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
    .sort((a, b) => a.name.localeCompare(b.name, 'uk'))
  const archivedCount = data.students.filter((s) => s.archived).length

  const open = openId ? data.students.find((s) => s.id === openId) : undefined
  if (open) return <StudentDetail key={open.id} student={open} onBack={() => setOpenId(null)} />
  if (notesOpen) return <NotesView onBack={() => setNotesOpen(false)} />

  return (
    <div className="space-y-5">
      <header className="flex animate-fade-up items-end justify-between px-1">
        <div>
          <div className="text-sm font-medium text-slate-500 dark:text-slate-400">
            {showArchived ? 'Колишні учні' : list.length ? studentsWord(list.length) : 'Поки нікого'}
          </div>
          <h1 className="text-[28px] leading-tight font-bold tracking-tight">{showArchived ? 'Архів' : 'Учні'}</h1>
        </div>
        {!showArchived && (
          <div className="mb-1 flex gap-2">
            <Button size="sm" className="bg-white! shadow-sm ring-1 ring-slate-900/5 dark:bg-slate-800!" onClick={() => setNotesOpen(true)}>
              <IconNote className="h-4 w-4" /> Нотатки
            </Button>
            <Button variant="primary" size="sm" onClick={onAddStudent}>
              <IconPlus className="h-4 w-4" /> Додати
            </Button>
          </div>
        )}
      </header>

      {list.length === 0 ? (
        <Empty
          icon={<IconUsers className="h-6 w-6" />}
          title={showArchived ? 'Архів порожній' : 'Тут будуть ваші учні'}
          action={
            !showArchived && (
              <Button variant="primary" onClick={onAddStudent}>
                <IconPlus className="h-5 w-5" /> Додати учня
              </Button>
            )
          }
        >
          {!showArchived && 'Додайте учня — і його заняття з’являться в розкладі.'}
        </Empty>
      ) : (
        <div className="space-y-2.5">
          {list.map((s, i) => (
            <Card key={s.id} delay={i} onClick={() => setOpenId(s.id)}>
              <div className="flex items-center gap-3">
                <Avatar name={s.name} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{s.name}</div>
                  <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{scheduleSummary(data.schedules, s.id)}</div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {studentSubjects(data.schedules, s.id).map((id) => (
                      <SubjectBadge key={id} subjectId={id} />
                    ))}
                    <StageBadge student={s} />
                    <BalanceLine b={ledger.byStudent.get(s.id)?.balance} />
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
        <button className="w-full py-2 text-sm font-medium text-slate-500" onClick={() => setShowArchived(!showArchived)}>
          {showArchived ? '← До активних учнів' : `Архів (${archivedCount})`}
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
              <Field label="Початок">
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
  const { store } = useData()
  const [name, setName] = useState('')
  const [contact, setContact] = useState('')
  const [birthday, setBirthday] = useState('')
  const [price, setPrice] = useState('')
  const [from, setFrom] = useState(today())
  const [slots, setSlots] = useState<SlotDraft[]>([])
  const [subjectId, setSubjectId] = useState<string | undefined>(undefined)

  const save = () => {
    const id = newId()
    const student: Student = {
      id,
      name: name.trim(),
      contacts: contactFromText(contact),
      birthday: birthday || undefined,
      prices: [{ from: '2000-01-01', amount: Number(price) || 0 }],
      archived: false,
    }
    void store.put('students', student)
    for (const s of slots) {
      void store.put('schedules', { id: newId(), studentId: id, weekday: s.weekday, time: s.time, duration: s.duration, from, subjectId } satisfies Schedule)
    }
    toast(`${student.name}: додано`)
    return id
  }

  return (
    <Sheet title="Новий учень" onClose={onClose}>
      {(close) => (
        <div className="space-y-5">
          <Field label="Ім’я учня">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Напр.: Петрик, 5 клас" />
          </Field>
          <Field label="Предмет" hint="Необов’язково. Можна вказати інший предмет для окремого дня чи заняття пізніше.">
            <SubjectPicker value={subjectId} onChange={setSubjectId} />
          </Field>
          <Field label="Ціна одного заняття, ₴">
            <MoneyInput value={price} onValue={setPrice} placeholder="Напр.: 500" />
          </Field>
          <Field label="Дата народження" hint="Необов’язково. Нагадаємо про день народження заздалегідь.">
            <Input type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} />
          </Field>
          <Field label="Контакт батьків" hint="Необов’язково. Телефон або нікнейм у Telegram (через @). Більше контактів — на сторінці учня.">
            <Input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="+380… або @нікнейм" />
          </Field>

          <div className="space-y-2.5">
            <div>
              <div className="text-[13px] font-semibold text-slate-600 dark:text-slate-300">У які дні заняття?</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Оберіть дні — заняття з’являтимуться в розкладі щотижня.</div>
            </div>
            <SlotsEditor slots={slots} onChange={setSlots} />
          </div>

          {slots.length > 0 ? (
            <div className="space-y-2">
              <Field label="Починаємо з" hint="Дата, з якої діє цей розклад.">
                <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              </Field>
              {from < today() && (
                <Warning>
                  Заняття від цієї дати до сьогодні вважатимуться <b>проведеними</b>. Якщо за них уже заплатили — одразу запишіть оплату, інакше вони
                  будуть показані як борг.
                </Warning>
              )}
            </div>
          ) : (
            <Hint>Немає постійного розкладу? Залиште дні порожніми — заняття можна додавати вручну.</Hint>
          )}

          <Button
            variant="primary"
            size="lg"
            className="w-full"
            onClick={() => {
              const id = save()
              close()
              setTimeout(() => onCreated(id), 220)
            }}
            disabled={!name.trim() || slots.some((s) => !s.time || s.duration <= 0)}
          >
            {name.trim() ? 'Додати учня' : 'Вкажіть ім’я'}
          </Button>
        </div>
      )}
    </Sheet>
  )
}
