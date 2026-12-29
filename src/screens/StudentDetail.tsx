import { studentSubjects } from './studentUtils'
import { TrialTag } from './TrialTag'
import { telegramUrl, telUrl } from './contactUtils'
import { useState, type ReactNode } from 'react'
import { useData } from '../data/useData'
import { newId } from '../data/store'
import type { StudentBalance } from '../domain/billing'
import { addDays, datePart, formatDayMedium, formatDayShort, formatDuration, timePart, today, weekdayEvery } from '../domain/dates'
import { currentPrice, lessonSpan, type Occurrence } from '../domain/occurrences'
import type { Break, Payment, PaymentKind, Schedule, Student } from '../domain/types'
import { confirmAction, cx, fmtMoney, lessonsWord, toast } from '../ui/format'
import { IconArchive, IconChevronLeft, IconPackage, IconPencil, IconPhone, IconPlus, IconSend, IconTrash, IconUndo, IconWallet } from '../ui/icons'
import { AnimatedMoney, Avatar, Badge, Button, Card, Empty, Field, Hint, Input, MoneyInput, Section, Sheet } from '../ui/kit'
import { DurationPicker, StatusBadge, WeekdayPicker } from './common'
import { LessonSheet } from './LessonSheet'
import { EndStudiesSheet, ResumeSheet } from './EndStudies'
import { AboutStudent, ContactsSection } from './contacts'
import { StudentNotes } from './notes'
import { contactsOf, migrateContacts } from '../domain/people'
import { BreakBadge, BreakList, BreakSheet } from './breaks'
import { SubjectBadge, SubjectPicker } from './subjects'

export function StudentDetail({ student, onBack }: { student: Student; onBack: () => void }) {
  const { data, ledger, store, now } = useData()
  const sl = ledger.byStudent.get(student.id)
  const b = sl?.balance
  const [sheet, setSheet] = useState<'payment' | 'refund' | 'edit' | 'slot' | 'end' | 'resume' | null>(null)
  const [breakEdit, setBreakEdit] = useState<Break | 'new' | null>(null)
  const [lesson, setLesson] = useState<Occurrence | null>(null)
  const [showAllLessons, setShowAllLessons] = useState(false)

  const d = today()
  const schedules = data.schedules
    .filter((s) => s.studentId === student.id && (!s.to || s.to >= d))
    .sort((a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time))
  const payments = data.payments.filter((p) => p.studentId === student.id).sort((a, b) => b.date.localeCompare(a.date))
  const occurrences = sl?.occurrences ?? []
  const past = occurrences.filter((o) => o.start <= now).reverse()
  const upcoming = occurrences.filter((o) => o.start > now && o.effectiveStatus === 'planned').slice(0, 4)
  const price = currentPrice(student, d)

  const endSchedule = async (s: Schedule) => {
    const ok = await confirmAction({
      title: 'Прибрати з розкладу?',
      message: `Заняття ${weekdayEvery(s.weekday)} о ${s.time} більше не з’являтимуться. Минулі заняття та оплати залишаться.`,
      confirmLabel: 'Прибрати',
      danger: true,
    })
    if (!ok) return
    if (s.from >= d) void store.remove('schedules', s.id)
    else void store.put('schedules', { ...s, to: addDays(d, -1) })
    toast('Розклад оновлено')
  }

  const deletePayment = async (p: Payment) => {
    const ok = await confirmAction({
      title: 'Видалити оплату?',
      message: `${fmtMoney(p.amount)} від ${formatDayShort(p.date)}. Баланс учня перерахується.`,
      confirmLabel: 'Видалити',
      danger: true,
    })
    if (!ok) return
    void store.remove('payments', p.id)
    toast('Оплату видалено')
  }

  const span = lessonSpan(occurrences)
  const startedOn = span.first ? datePart(span.first.start) : schedules[0]?.from
  const ended = !!student.endedAt || student.archived

  const toggleArchive = () => {
    void store.put('students', { ...student, archived: !student.archived })
    toast(student.archived ? 'Учень знову у списку' : 'Учня перенесено в архів')
    if (!student.archived) onBack()
  }

  // quick "write / call" chips: student first, then contacts (Telegram preferred)
  const quick = [
    { key: 'me', label: 'Учень', phone: student.phone, telegram: student.telegram },
    ...contactsOf(student).map((c) => ({ key: c.id, label: c.role, phone: c.phone, telegram: c.telegram })),
  ]
    .filter((q) => q.phone || q.telegram)
    .map((q) => ({ key: q.key, label: q.label, tg: !!q.telegram, href: q.telegram ? telegramUrl(q.telegram) : telUrl(q.phone!) }))

  return (
    <div className="space-y-6">
      <div className="animate-fade-up">
        <button className="-ml-1 flex items-center gap-0.5 py-2 text-[15px] font-medium text-indigo-600 dark:text-indigo-400" onClick={onBack}>
          <IconChevronLeft className="h-5 w-5" /> Усі учні
        </button>
        <div className="mt-1 flex items-center gap-4">
          <Avatar name={student.name} size={64} />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl font-bold tracking-tight">{student.name} <TrialTag studentId={student.id} /></h1>
            <div className="text-sm text-slate-500 dark:text-slate-400">{fmtMoney(price)} за заняття</div>
            {startedOn && (
              <div className="text-xs text-slate-400">
                {student.endedAt
                  ? `Заняття: ${formatDayShort(startedOn)} ${startedOn.slice(0, 4)} – ${formatDayShort(student.endedAt)} ${student.endedAt.slice(0, 4)}`
                  : startedOn > today()
                    ? `Перше заняття ${formatDayShort(startedOn)}`
                    : `Займається з ${formatDayShort(startedOn)} ${startedOn.slice(0, 4)}`}
              </div>
            )}
          </div>
          <button
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-slate-500 shadow-sm ring-1 ring-slate-900/5 transition active:scale-90 dark:bg-slate-800"
            onClick={() => setSheet('edit')}
            aria-label="Редагувати"
          >
            <IconPencil className="h-4.5 w-4.5" />
          </button>
        </div>
        <div className="mt-3 empty:hidden">
          <BreakBadge studentId={student.id} />
        </div>
        {quick.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {quick.map((q) => (
              <a
                key={q.key}
                href={q.href}
                target={q.href.startsWith('http') ? '_blank' : undefined}
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-sm font-semibold text-indigo-600 shadow-sm ring-1 ring-slate-900/5 transition active:scale-95 dark:bg-slate-800 dark:text-indigo-300"
              >
                {q.tg ? <IconSend className="h-4 w-4" /> : <IconPhone className="h-4 w-4" />} {q.label}
              </a>
            ))}
          </div>
        )}
      </div>

      {b && <BalanceHero b={b} price={price} onPay={() => setSheet('payment')} />}

      <Section
        title="Розклад"
        action={
          <Button variant="ghost" size="sm" onClick={() => setSheet('slot')}>
            <IconPlus className="h-4 w-4" /> Додати день
          </Button>
        }
      >
        {schedules.length === 0 ? (
          <Empty>Постійних занять немає</Empty>
        ) : (
          <Card className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
            {schedules.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 px-4 py-3">
                <div>
                  <div className="font-semibold first-letter:uppercase">
                    {weekdayEvery(s.weekday)} о {s.time}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <SubjectBadge subjectId={s.subjectId} />
                    {formatDuration(s.duration)}
                    {s.from > d && ` · починаючи з ${formatDayShort(s.from)}`}
                  </div>
                </div>
                <button className="flex h-9 w-9 items-center justify-center rounded-full text-slate-400 transition active:scale-90 active:bg-rose-50 active:text-rose-500" onClick={() => endSchedule(s)} aria-label="Прибрати з розкладу">
                  <IconTrash className="h-4.5 w-4.5" />
                </button>
              </div>
            ))}
          </Card>
        )}
      </Section>

      {upcoming.length > 0 && (
        <Section title="Найближчі заняття">
          <Card className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
            {upcoming.map((o) => {
              const f = sl?.forecast.get(o.id)
              return (
                <button key={o.id} className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition active:bg-slate-50 dark:active:bg-slate-800" onClick={() => setLesson(o)}>
                  <span className="text-[15px]">
                    <span className="font-medium">{formatDayMedium(datePart(o.start))}</span>
                    <span className="text-slate-500"> · {timePart(o.start)}</span>
                    {o.moved && <span className="text-xs text-amber-600"> · перенесено</span>}
                  </span>
                  {f && f.unpaid === 0 ? <Badge tone="green">✓ оплачено</Badge> : <span className="text-sm whitespace-nowrap text-slate-400">{fmtMoney(o.price)}</span>}
                </button>
              )
            })}
          </Card>
        </Section>
      )}

      <Section
        title="Канікули та паузи"
        action={
          <Button variant="ghost" size="sm" onClick={() => setBreakEdit('new')}>
            <IconPlus className="h-4 w-4" /> Додати
          </Button>
        }
      >
        <BreakList studentId={student.id} onEdit={setBreakEdit} />
      </Section>

      <Section title="Оплати">
        {payments.length === 0 ? (
          <Empty icon={<IconWallet className="h-6 w-6" />} title="Оплат ще немає">
            Коли учень заплатить — натисніть «Записати оплату».
          </Empty>
        ) : (
          <Card className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
            {payments.map((p) => {
              const pkg = b?.packages.find((x) => x.paymentId === p.id)
              const meta = PAYMENT_META[p.kind]
              return (
                <div key={p.id} className="flex items-center gap-3 px-4 py-3">
                  <div className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl', meta.iconCls)}>{meta.icon}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-semibold">
                        {p.kind === 'package' ? `Пакет на ${lessonsWord(p.lessonsCount ?? 0)}` : meta.label}
                      </span>
                      <span className={cx('font-bold tabular-nums', p.kind === 'refund' ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400')}>
                        {p.kind === 'refund' ? '−' : '+'}
                        {fmtMoney(p.amount)}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {formatDayMedium(p.date)}
                      {p.note && ` · ${p.note}`}
                    </div>
                    {pkg && (
                      <div className="mt-1.5">
                        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className={cx('h-full rounded-full transition-all duration-700', pkg.refunded ? 'bg-slate-300' : 'bg-indigo-500')}
                            style={{ width: `${((pkg.total - pkg.left) / pkg.total) * 100}%` }}
                          />
                        </div>
                        <div className="mt-1 text-xs text-slate-500">
                          {pkg.refunded ? 'Залишок повернено' : pkg.left === 0 ? 'Пакет використано повністю' : `Використано ${pkg.total - pkg.left} з ${pkg.total}, залишилось ${pkg.left}`}
                        </div>
                      </div>
                    )}
                  </div>
                  <button className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-300 transition active:scale-90 active:text-rose-500" onClick={() => deletePayment(p)} aria-label="Видалити оплату">
                    <IconTrash className="h-4 w-4" />
                  </button>
                </div>
              )
            })}
          </Card>
        )}
      </Section>

      <AboutStudent student={student} onEdit={() => setSheet('edit')} />

      <ContactsSection student={student} />

      <StudentNotes student={student} onOpenLesson={setLesson} />

      <Section title="Історія занять">
        {past.length === 0 ? (
          <Empty>Ще не було жодного заняття</Empty>
        ) : (
          <>
            <Card className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
              {(showAllLessons ? past : past.slice(0, 8)).map((o) => {
                const a = b?.allocations.get(o.id)
                return (
                  <button key={o.id} className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition active:bg-slate-50 dark:active:bg-slate-800" onClick={() => setLesson(o)}>
                    <span className="text-[15px]">
                      <span className="font-medium">{formatDayMedium(datePart(o.start))}</span>
                      <span className="text-slate-500"> · {timePart(o.start)}</span>
                    </span>
                    <span className="flex gap-1">
                      {o.effectiveStatus !== 'done' && <StatusBadge o={o} />}
                      {a && (a.unpaid > 0 ? <Badge tone="red">не оплачено</Badge> : <Badge tone="green">✓ {a.packageId ? 'з пакета' : 'оплачено'}</Badge>)}
                    </span>
                  </button>
                )
              })}
            </Card>
            {past.length > 8 && !showAllLessons && (
              <button className="w-full py-2 text-sm font-medium text-indigo-600" onClick={() => setShowAllLessons(true)}>
                Показати всі ({past.length})
              </button>
            )}
          </>
        )}
      </Section>

      {ended ? (
        <div className="space-y-2">
          <div className="rounded-2xl bg-slate-200/60 p-3.5 text-center text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            👋 Навчання завершено{student.endedAt && ` ${formatDayShort(student.endedAt)}`}
          </div>
          <Button variant="primary" className="w-full" onClick={() => setSheet('resume')}>
            <IconUndo className="h-4 w-4" /> Учень повертається до занять
          </Button>
          <Button variant="secondary" className="w-full text-slate-500" onClick={toggleArchive}>
            <IconArchive className="h-4 w-4" /> {student.archived ? 'Показати у списку учнів' : 'Сховати в архів'}
          </Button>
        </div>
      ) : (
        <Button variant="secondary" className="w-full text-slate-500" onClick={() => setSheet('end')}>
          👋 Завершити навчання
        </Button>
      )}

      {sheet === 'payment' && <PaymentSheet student={student} onClose={() => setSheet(null)} />}
      {sheet === 'refund' && <PaymentSheet student={student} initialKind="refund" onClose={() => setSheet(null)} />}
      {sheet === 'resume' && <ResumeSheet student={student} onClose={() => setSheet(null)} />}
      {sheet === 'end' && <EndStudiesSheet student={student} onClose={() => setSheet(null)} onRefund={() => setSheet('refund')} onArchived={onBack} />}
      {sheet === 'edit' && <EditStudentSheet student={student} onClose={() => setSheet(null)} />}
      {sheet === 'slot' && <AddSlotSheet student={student} onClose={() => setSheet(null)} />}
      {breakEdit && (
        <BreakSheet studentId={student.id} existing={breakEdit === 'new' ? undefined : breakEdit} onClose={() => setBreakEdit(null)} />
      )}
      {lesson && <LessonSheet occurrence={lesson} onClose={() => setLesson(null)} />}
    </div>
  )
}

function BalanceHero({ b, price, onPay }: { b: StudentBalance; price: number; onPay: () => void }) {
  let tone: string
  let label: string
  let value: ReactNode
  let sub: ReactNode
  if (b.debtAmount > 0) {
    tone = 'from-rose-500 to-pink-600 shadow-rose-500/30'
    label = `Не оплачено ${lessonsWord(b.debtCount)}`
    value = <AnimatedMoney value={b.debtAmount} />
    sub = 'Заняття вже відбулися, але ще не оплачені'
  } else if (b.prepaidLessons > 0 || b.moneyLeft > 0) {
    tone = 'from-emerald-500 to-teal-600 shadow-emerald-500/30'
    label = 'Оплачено наперед'
    value = `ще ${lessonsWord(b.prepaidLessons)}`
    sub = [b.packageLeft ? `з пакета: ${b.packageLeft}` : '', b.moneyLeft ? `на балансі ${fmtMoney(b.moneyLeft)}` : ''].filter(Boolean).join(' · ')
  } else {
    tone = 'from-indigo-500 to-violet-600 shadow-indigo-500/30'
    label = 'Баланс'
    value = 'Все оплачено ✓'
    sub = price ? `Наступне заняття — ${fmtMoney(price)}` : 'Боргів немає'
  }
  return (
    <div className={cx('animate-fade-up rounded-[28px] bg-linear-to-br p-5 text-white shadow-xl [animation-delay:60ms]', tone)}>
      <div className="text-sm font-medium text-white/85">{label}</div>
      <div className="mt-1 text-[32px] leading-tight font-bold tracking-tight tabular-nums">{value}</div>
      {sub && <div className="mt-1 text-sm text-white/80">{sub}</div>}
      <button
        onClick={onPay}
        className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-white/95 text-[15px] font-semibold text-slate-900 shadow-sm transition active:scale-[0.97]"
      >
        <IconPlus className="h-5 w-5" /> Записати оплату
      </button>
    </div>
  )
}

const PAYMENT_META: Record<PaymentKind, { label: string; desc: string; icon: ReactNode; iconCls: string }> = {
  money: {
    label: 'Оплата за заняття',
    desc: 'Гроші за одне чи кілька занять',
    icon: <IconWallet className="h-5 w-5" />,
    iconCls: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300',
  },
  package: {
    label: 'Пакет занять',
    desc: 'Наперед за кілька занять за спеціальною ціною',
    icon: <IconPackage className="h-5 w-5" />,
    iconCls: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300',
  },
  refund: {
    label: 'Повернення',
    desc: 'Повернули гроші за невикористані заняття',
    icon: <IconUndo className="h-5 w-5" />,
    iconCls: 'bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-300',
  },
}

function PaymentSheet({ student, onClose, initialKind = 'money' }: { student: Student; onClose: () => void; initialKind?: PaymentKind }) {
  const { ledger, store } = useData()
  const b = ledger.byStudent.get(student.id)?.balance
  const price = currentPrice(student, today())
  const openPackages = (b?.packages ?? []).filter((p) => p.left > 0)
  const canRefund = openPackages.length > 0 || (b?.moneyLeft ?? 0) > 0

  const [kind, setKind] = useState<PaymentKind>(initialKind)
  const [date, setDate] = useState(today())
  const [amount, setAmount] = useState(() => {
    if (initialKind === 'refund') {
      const pkg = openPackages[0]
      return pkg ? String(Math.round(pkg.left * pkg.unitPrice)) : String(b?.moneyLeft ?? '')
    }
    return String(b && b.debtAmount > 0 ? b.debtAmount : price || '')
  })
  const [count, setCount] = useState(8)
  const [packageId, setPackageId] = useState(openPackages[0]?.paymentId ?? '')
  const [note, setNote] = useState('')

  const refundSuggestion = (pid: string) => {
    const pkg = openPackages.find((p) => p.paymentId === pid)
    return pkg ? String(Math.round(pkg.left * pkg.unitPrice)) : String(b?.moneyLeft ?? '')
  }

  const changeKind = (k: PaymentKind) => {
    setKind(k)
    if (k === 'money') setAmount(String(b && b.debtAmount > 0 ? b.debtAmount : price || ''))
    if (k === 'package') setAmount(String(price * count || ''))
    if (k === 'refund') setAmount(refundSuggestion(packageId))
  }

  const quick: { label: string; value: number }[] = []
  if (kind === 'money') {
    if (price) quick.push({ label: `1 заняття`, value: price })
    if (b && b.debtAmount > 0 && b.debtAmount !== price) quick.push({ label: `весь борг`, value: b.debtAmount })
    if (price) quick.push({ label: '4 заняття', value: price * 4 })
  }

  const kinds = (['money', 'package', 'refund'] as PaymentKind[]).filter((k) => k !== 'refund' || canRefund)

  return (
    <Sheet title="Записати оплату" subtitle={student.name} onClose={onClose}>
      {(close) => (
        <div className="space-y-5">
          <div className="space-y-2">
            {kinds.map((k) => {
              const m = PAYMENT_META[k]
              const on = kind === k
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => changeKind(k)}
                  className={cx(
                    'flex w-full items-center gap-3 rounded-2xl p-3 text-left ring-2 transition-all duration-200 active:scale-[0.98]',
                    on ? 'bg-indigo-50/70 ring-indigo-500 dark:bg-indigo-950/40' : 'bg-slate-50 ring-transparent dark:bg-slate-800/60',
                  )}
                >
                  <div className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl', m.iconCls)}>{m.icon}</div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[15px] font-semibold">{m.label}</div>
                    <div className="text-xs leading-snug text-slate-500 dark:text-slate-400">{m.desc}</div>
                  </div>
                  <div className={cx('flex h-5 w-5 items-center justify-center rounded-full border-2 transition', on ? 'border-indigo-500 bg-indigo-500' : 'border-slate-300 dark:border-slate-600')}>
                    {on && <div className="h-2 w-2 animate-pop rounded-full bg-white" />}
                  </div>
                </button>
              )
            })}
          </div>

          {kind === 'money' && b && b.debtAmount > 0 && (
            <Hint>
              Зараз не оплачено <b>{lessonsWord(b.debtCount)}</b> на <b>{fmtMoney(b.debtAmount)}</b>. Оплата спершу покриє найстаріші з них.
            </Hint>
          )}

          {kind === 'package' && (
            <Field label="Скільки занять у пакеті?">
              <div className="flex flex-wrap gap-2">
                {[4, 8, 10, 12].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => {
                      setCount(n)
                      setAmount(String(price * n || amount))
                    }}
                    className={cx(
                      'min-h-10 min-w-12 rounded-full px-4 text-sm font-semibold transition-all active:scale-95',
                      count === n ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30' : 'bg-slate-100 dark:bg-slate-800',
                    )}
                  >
                    {n}
                  </button>
                ))}
                <MoneyInput integer value={count ? String(count) : ''} onValue={(v) => setCount(Number(v))} className="w-20 min-h-10!" aria-label="Інша кількість" />
              </div>
            </Field>
          )}

          {kind === 'refund' && (
            <Field label="Що повертаєте?">
              <div className="space-y-2">
                {openPackages.map((p) => (
                  <button
                    key={p.paymentId}
                    type="button"
                    onClick={() => {
                      setPackageId(p.paymentId)
                      setAmount(refundSuggestion(p.paymentId))
                    }}
                    className={cx('w-full rounded-2xl p-3 text-left text-sm ring-2 transition', packageId === p.paymentId ? 'ring-indigo-500' : 'bg-slate-50 ring-transparent dark:bg-slate-800/60')}
                  >
                    <div className="font-semibold">Залишок пакета від {formatDayShort(p.date)}</div>
                    <div className="text-xs text-slate-500">
                      невикористано {lessonsWord(p.left)} з {p.total} · пакет буде закрито
                    </div>
                  </button>
                ))}
                {(b?.moneyLeft ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setPackageId('')
                      setAmount(refundSuggestion(''))
                    }}
                    className={cx('w-full rounded-2xl p-3 text-left text-sm ring-2 transition', packageId === '' ? 'ring-indigo-500' : 'bg-slate-50 ring-transparent dark:bg-slate-800/60')}
                  >
                    <div className="font-semibold">Передоплату</div>
                    <div className="text-xs text-slate-500">на балансі {fmtMoney(b?.moneyLeft ?? 0)}</div>
                  </button>
                )}
              </div>
            </Field>
          )}

          <Field
            label={kind === 'refund' ? 'Скільки повернули, ₴' : kind === 'package' ? 'Вартість пакета, ₴' : 'Скільки заплатили, ₴'}
            hint={kind === 'package' && count > 0 && Number(amount) > 0 ? `Виходить ${fmtMoney(Math.round((Number(amount) / count) * 100) / 100)} за одне заняття` : undefined}
          >
            <MoneyInput value={amount} onValue={setAmount} className="text-lg font-semibold" />
          </Field>
          {quick.length > 0 && (
            <div className="-mt-2 flex flex-wrap gap-2">
              {quick.map((q) => (
                <button key={q.label} type="button" onClick={() => setAmount(String(q.value))} className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 transition active:scale-95 dark:bg-slate-800 dark:text-slate-300">
                  {q.label} · {fmtMoney(q.value)}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <Field label="Дата оплати">
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="Коментар">
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Напр.: на картку" />
            </Field>
          </div>

          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={!(Number(amount) > 0) || !date || (kind === 'package' && !(count > 0))}
            onClick={() => {
              const p: Payment = {
                id: newId(),
                studentId: student.id,
                date,
                kind,
                amount: Number(amount),
                lessonsCount: kind === 'package' ? count : undefined,
                packageId: kind === 'refund' && packageId ? packageId : undefined,
                note: note.trim() || undefined,
              }
              void store.put('payments', p)
              toast(kind === 'refund' ? 'Повернення записано' : `Оплату ${fmtMoney(p.amount)} записано`)
              close()
            }}
          >
            Зберегти
          </Button>
        </div>
      )}
    </Sheet>
  )
}

function EditStudentSheet({ student, onClose }: { student: Student; onClose: () => void }) {
  const { store } = useData()
  const current = currentPrice(student, today())
  const [name, setName] = useState(student.name)
  const [note, setNote] = useState(student.note ?? '')
  const [birthday, setBirthday] = useState(student.birthday ?? '')
  const [phone, setPhone] = useState(student.phone ?? '')
  const [telegram, setTelegram] = useState(student.telegram ? `@${student.telegram}` : '')
  const [price, setPrice] = useState(String(current))
  const [priceFrom, setPriceFrom] = useState(today())
  const priceChanged = Number(price) !== current

  return (
    <Sheet title="Про учня" onClose={onClose}>
      {(close) => (
        <div className="space-y-5">
          <Field label="Ім’я учня">
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Дата народження" hint="Нагадаємо заздалегідь у розкладі.">
            <Input type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Телефон учня">
              <Input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+380…" />
            </Field>
            <Field label="Telegram учня">
              <Input value={telegram} onChange={(e) => setTelegram(e.target.value)} placeholder="@нікнейм" />
            </Field>
          </div>
          <Field label="Коротко про учня">
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Напр.: 9 клас, готується до НМТ" />
          </Field>
          <p className="-mt-2 text-xs text-slate-500">Контакти батьків — у розділі «Батьки та контакти» на сторінці учня.</p>
          <Field label="Ціна одного заняття, ₴">
            <MoneyInput value={price} onValue={setPrice} />
          </Field>
          {priceChanged && (
            <div className="animate-fade-up space-y-2">
              <Field label="Нова ціна діє з">
                <Input type="date" value={priceFrom} onChange={(e) => setPriceFrom(e.target.value)} />
              </Field>
              <Hint>Заняття до цієї дати залишаться за старою ціною ({fmtMoney(current)}).</Hint>
            </div>
          )}
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={!name.trim()}
            onClick={() => {
              let prices = student.prices
              if (priceChanged) prices = [...prices.filter((p) => p.from !== priceFrom), { from: priceFrom, amount: Number(price) }]
              void store.put('students', {
                ...migrateContacts(student),
                name: name.trim(),
                note: note.trim() || undefined,
                birthday: birthday || undefined,
                phone: phone.trim() || undefined,
                telegram: telegram.trim().replace(/^@/, '') || undefined,
                prices,
              })
              toast('Збережено')
              close()
            }}
          >
            Зберегти
          </Button>
        </div>
      )}
    </Sheet>
  )
}

function AddSlotSheet({ student, onClose }: { student: Student; onClose: () => void }) {
  const { store, data } = useData()
  const [subjectId, setSubjectId] = useState<string | undefined>(studentSubjects(data.schedules, student.id)[0])
  const [weekday, setWeekday] = useState<number | null>(null)
  const [time, setTime] = useState('16:00')
  const [duration, setDuration] = useState(60)
  const [from, setFrom] = useState(today())

  return (
    <Sheet title="Додати день занять" subtitle={student.name} onClose={onClose}>
      {(close) => (
        <div className="space-y-5">
          <Field label="День тижня">
            <WeekdayPicker selected={weekday ? [weekday] : []} onToggle={setWeekday} />
          </Field>
          <Field label="Початок">
            <Input type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
          <Field label="Тривалість">
            <DurationPicker value={duration} onChange={setDuration} />
          </Field>
          <Field label="Предмет">
            <SubjectPicker value={subjectId} onChange={setSubjectId} />
          </Field>
          <Field label="Починаючи з">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Hint>Щоб змінити час постійного заняття: видаліть старий день і додайте новий. Минулі заняття не зміняться.</Hint>
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={!weekday || !time || duration <= 0}
            onClick={() => {
              void store.put('schedules', { id: newId(), studentId: student.id, weekday: weekday!, time, duration, from, subjectId } satisfies Schedule)
              toast('День додано до розкладу')
              close()
            }}
          >
            {weekday ? `Додати: ${weekdayEvery(weekday)} о ${time}` : 'Оберіть день'}
          </Button>
        </div>
      )}
    </Sheet>
  )
}
