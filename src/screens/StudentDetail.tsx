import { tidy } from '../i18n/tidy'
import { isCurrentSlot, studentSubjects } from './studentUtils'
import { TrialTag } from './TrialTag'
import { telegramName, telegramUrl, telUrl } from './contactUtils'
import { useEffect, useState, type ReactNode } from 'react'
import { useData } from '../data/useData'
import { newId } from '../data/store'
import { allocate, isPriced, refundable, round, type StudentBalance } from '../domain/billing'
import { EARLIEST_START, addDays, datePart, formatDayDated, formatDayShort, formatDayShortDated, formatDuration, timePart, today, weekday as weekdayOf, weekdayEvery } from '../domain/dates'
import { currentPrice, lessonSpan, priceAt, settleEnd, withPrice, type Occurrence } from '../domain/occurrences'
import { chargedBy, defaultSlotStart, hasLessonOn, moneyChange, planSlotRemoval, recordsOf, slotConflicts } from '../domain/studies'
import { confirmCharge, confirmReprice } from './confirmCharge'
import type { Break, Payment, PaymentKind, Schedule, Student } from '../domain/types'
import { roleLabel, t } from '../i18n'
import { Rich } from '../ui/Rich'
import { confirmAction, cx, fmtMoney, lessonsWord, toast } from '../ui/format'
import { IconArchive, IconChevronLeft, IconPackage, IconPencil, IconPhone, IconPlus, IconSend, IconTrash, IconUndo, IconWallet } from '../ui/icons'
import { AnimatedMoney, Avatar, Badge, Button, Card, Empty, Field, Fold, Hint, Input, MoneyInput, Section, Sheet, SheetAction, ShowMore, Warning } from '../ui/kit'
import { expectMoment, isMoment, takeMoment } from '../ui/moments'
import { DoorScene } from '../ui/scenes'
import { RowList } from '../ui/RowList'
import { DurationPicker, StatusBadge, WeekdayPicker } from './common'
import { LessonSheet } from './LessonSheet'
import { EndStudiesSheet, ResumeSheet } from './EndStudies'
import { AboutStudent, ContactsSection } from './contacts'
import { StudentNotes } from './notes'
import { StudentGoals } from './goals'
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

  /** the first student has just been added: a word of welcome until the page is left */
  const [first] = useState(() => isMoment('first-student'))
  useEffect(() => void takeMoment('first-student'), [])

  const d = today()
  const schedules = data.schedules
    .filter((s) => s.studentId === student.id && isCurrentSlot(s, d))
    .sort((a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time))
  const payments = data.payments.filter((p) => p.studentId === student.id).sort((a, b) => b.date.localeCompare(a.date))
  const occurrences = sl?.occurrences ?? []
  const past = occurrences.filter((o) => o.start <= now).reverse()
  const upcoming = occurrences.filter((o) => o.start > now && o.effectiveStatus === 'planned').slice(0, 4)
  const price = currentPrice(student, d)

  const endSchedule = async (s: Schedule) => {
    const plan = planSlotRemoval(data, s, now)
    const message = [
      t.student.removeSlotText(t.dates.everyAt(weekdayEvery(s.weekday), s.time)),
      plan.remove.length > 0 && t.student.removeSlotSaved(plan.remove.length),
    ]
    const ok = await confirmAction({
      title: t.student.removeSlotTitle,
      message: message.filter(Boolean).join(' '),
      confirmLabel: t.student.remove,
      danger: true,
    })
    if (!ok) return
    for (const l of plan.save) void store.put('lessons', l)
    if (plan.schedule) void store.put('schedules', plan.schedule)
    else void store.remove('schedules', s.id)
    for (const id of plan.remove) void store.remove('lessons', id)
    toast(t.student.scheduleUpdated)
  }

  // for a student archived by an early version the last payment marks where lessons stop: write that
  // day down before payments change, or a debt paid now would bill every week up to today
  const keepImpliedEnd = () => {
    if (student.archived && !student.endedAt) void store.put('students', settleEnd(data, student, d))
  }

  const deletePayment = async (p: Payment) => {
    // a refund of a package goes with it: on its own it would count as money returned from nowhere
    const refunds = p.kind === 'package' ? payments.filter((r) => r.packageId === p.id) : []
    const ok = await confirmAction({
      title: t.student.deletePaymentTitle,
      message: [
        t.student.deletePaymentText(fmtMoney(p.amount), formatDayDated(p.date)),
        refunds.length > 0 && t.student.deletePaymentRefunds(fmtMoney(refunds.reduce((sum, r) => sum + r.amount, 0))),
        p.kind === 'money' && payments.some((r) => r.kind === 'refund') && t.student.deletePaymentHasRefund,
      ]
        .filter(Boolean)
        .join(' '),
      confirmLabel: t.common.delete,
      danger: true,
    })
    if (!ok) return
    keepImpliedEnd()
    for (const r of refunds) void store.remove('payments', r.id)
    void store.remove('payments', p.id)
    toast(t.student.paymentDeleted)
  }

  const span = lessonSpan(occurrences)
  const startedOn = span.first ? datePart(span.first.start) : schedules[0]?.from
  const ended = !!student.endedAt || student.archived

  const toggleArchive = () => {
    // showing again must not change the bill: an end that was only implied by the archive is written down
    void store.put('students', student.archived ? { ...settleEnd(data, student, d), archived: false } : { ...student, archived: true })
    toast(student.archived ? t.student.unarchived : t.student.archived)
    if (!student.archived) onBack()
  }

  const deleteForGood = async () => {
    const ok = await confirmAction({
      title: t.student.deleteTitle(student.name),
      message: t.student.deleteText,
      confirmLabel: t.common.delete,
      cancelLabel: t.common.back,
      danger: true,
    })
    if (!ok) return
    onBack()
    for (const r of recordsOf(data, student.id)) void store.remove(r.collection, r.id)
    toast(t.student.deletedForGood)
  }

  // quick "write / call" chips: student first, then contacts (Telegram preferred)
  const quick = [
    { key: 'me', label: t.common.student, phone: student.phone, telegram: student.telegram },
    ...contactsOf(student).map((c) => ({ key: c.id, label: roleLabel(c.role), phone: c.phone, telegram: c.telegram })),
  ]
    .filter((q) => q.phone || q.telegram)
    .map((q) => ({ key: q.key, label: q.label, tg: !!q.telegram, href: q.telegram ? telegramUrl(q.telegram) : telUrl(q.phone!) }))

  const pastRow = (o: Occurrence) => {
    const a = b?.allocations.get(o.id)
    return (
      <button key={o.id} className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition active:bg-slate-50 dark:active:bg-slate-800" onClick={() => setLesson(o)}>
        <span className="text-[15px]">
          <span className="font-medium">{formatDayDated(datePart(o.start))}</span>
          <span className="text-muted">{'\u00a0· '}{timePart(o.start)}</span>
        </span>
        <span className="flex gap-1">
          {o.effectiveStatus !== 'done' && <StatusBadge o={o} />}
          {a && (a.unpaid > 0 ? <Badge tone="red">{t.student.notPaid}</Badge> : (a.packageId || o.price > 0) && <Badge tone="green">✓ {a.packageId ? t.student.fromPackage : t.student.paidWord}</Badge>)}
        </span>
      </button>
    )
  }

  return (
    <div className="space-y-6">
      <div className="animate-fade-up">
        <button className="-ml-1 flex items-center gap-0.5 py-2 text-[15px] font-medium text-indigo-600 dark:text-indigo-400" onClick={onBack}>
          <IconChevronLeft className="h-5 w-5" /> {t.student.all}
        </button>
        <div className="mt-1 flex items-center gap-4">
          <Avatar name={student.name} size={64} />
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl wrap-anywhere font-bold tracking-tight">{student.name} <TrialTag studentId={student.id} /></h1>
            {price > 0 && <div className="text-sm text-muted">{t.student.perLesson(fmtMoney(price))}</div>}
            {startedOn && (
              <div className="text-xs text-muted">
                {student.endedAt
                  ? t.student.period(`${formatDayShort(startedOn)} ${startedOn.slice(0, 4)}`, `${formatDayShort(student.endedAt)} ${student.endedAt.slice(0, 4)}`)
                  : startedOn > today()
                    ? t.student.firstLesson(formatDayShort(startedOn))
                    : t.student.since(`${formatDayShort(startedOn)} ${startedOn.slice(0, 4)}`)}
              </div>
            )}
          </div>
          <button
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-muted shadow-sm ring-1 ring-slate-900/5 transition active:scale-90 dark:bg-slate-800"
            onClick={() => setSheet('edit')}
            aria-label={t.common.edit}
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

      {first && (
        <Card className="flex animate-fade-up items-center gap-3 py-2.5!">
          <div className="w-24 shrink-0">
            <DoorScene />
          </div>
          <div className="min-w-0">
            <div className="font-semibold">{t.student.first}</div>
            <div className="mt-0.5 text-sm leading-snug text-muted">{t.student.firstText}</div>
          </div>
        </Card>
      )}

      {b && <BalanceHero key={`balance-${student.id}`} studentId={student.id} b={b} price={price} ended={ended && upcoming.length === 0} onPay={() => setSheet('payment')} />}

      <Section
        title={t.student.schedule}
        action={
          <Button variant="ghost" size="sm" onClick={() => setSheet('slot')}>
            <IconPlus className="h-4 w-4" /> {t.student.addDay}
          </Button>
        }
      >
        {schedules.length === 0 ? (
          <Empty>{t.student.noRegular}</Empty>
        ) : (
          <Card className="p-0">
            <RowList items={schedules} className="divide-y divide-slate-100 dark:divide-slate-800">
              {(s) => (
                <div className="flex items-center justify-between gap-2 px-4 py-3">
                  <div>
                    <div className="font-semibold first-letter:uppercase">
                      {t.dates.everyAt(weekdayEvery(s.weekday), s.time)}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                      <SubjectBadge subjectId={s.subjectId} />
                      {formatDuration(s.duration)}
                      {s.from > d && `\u00a0· ${t.student.startingFrom(formatDayShort(s.from))}`}
                    </div>
                  </div>
                  <button className="flex h-9 w-9 items-center justify-center rounded-full text-muted transition active:scale-90 active:bg-rose-50 active:text-rose-500" onClick={() => endSchedule(s)} aria-label={t.student.removeFromSchedule}>
                    <IconTrash className="h-4.5 w-4.5" />
                  </button>
                </div>
              )}
            </RowList>
          </Card>
        )}
      </Section>

      {upcoming.length > 0 && (
        <Section title={t.student.upcoming}>
          <Card className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
            {upcoming.map((o) => {
              const f = sl?.forecast.get(o.id)
              return (
                <button key={o.id} className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition active:bg-slate-50 dark:active:bg-slate-800" onClick={() => setLesson(o)}>
                  <span className="text-[15px]">
                    <span className="font-medium">{formatDayDated(datePart(o.start))}</span>
                    <span className="text-muted">{'\u00a0· '}{timePart(o.start)}</span>
                    {o.moved && <span className="text-xs text-amber-700 dark:text-amber-400">{'\u00a0· '}{t.student.moved}</span>}
                  </span>
                  {f && f.unpaid === 0 && (f.packageId || o.price > 0) ? <Badge tone="green">{t.student.paid}</Badge> : <span className="text-sm whitespace-nowrap text-muted">{fmtMoney(o.price)}</span>}
                </button>
              )
            })}
          </Card>
        </Section>
      )}

      <StudentGoals key={student.id} studentId={student.id} />

      <Section
        title={t.student.breaks}
        action={
          <Button variant="ghost" size="sm" onClick={() => setBreakEdit('new')}>
            <IconPlus className="h-4 w-4" /> {t.common.add}
          </Button>
        }
      >
        <BreakList studentId={student.id} onEdit={setBreakEdit} />
      </Section>

      <Section title={t.student.payments}>
        {payments.length === 0 ? (
          <Empty icon={<IconWallet className="h-6 w-6" />} title={t.student.noPayments}>
            {t.student.noPaymentsText}
          </Empty>
        ) : (
          <Card className="p-0">
            <RowList items={payments} className="divide-y divide-slate-100 dark:divide-slate-800">
              {(p) => {
                const pkg = b?.packages.find((x) => x.paymentId === p.id)
                const meta = PAYMENT_META[p.kind]
                const kindLabel = t.student.kinds[p.kind].label
                return (
                  <div className="flex items-center gap-3 px-4 py-3">
                    <div className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl', meta.iconCls)}>{meta.icon}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="min-w-0 text-sm font-semibold">
                          {p.kind === 'package' ? t.student.packageOf(lessonsWord(p.lessonsCount ?? 0)) : kindLabel}
                        </span>
                        <span className={cx('shrink-0 whitespace-nowrap font-bold tabular-nums', p.kind === 'refund' ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400')}>
                          {p.kind === 'refund' ? '−' : '+'}
                          {fmtMoney(p.amount)}
                        </span>
                      </div>
                      <div className="text-xs text-muted">
                        {formatDayDated(p.date)}
                        {p.note && `\u00a0· ${tidy(p.note)}`}
                      </div>
                      {pkg && (
                        <div className="mt-1.5">
                          <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className={cx('h-full animate-grow rounded-full transition-all duration-700', pkg.refunded ? 'bg-slate-300' : 'bg-indigo-500')}
                              style={{ width: `${((pkg.total - pkg.left) / pkg.total) * 100}%` }}
                            />
                          </div>
                          <div className="mt-1 text-xs text-muted">
                            {pkg.refunded ? t.student.packageRefunded(fmtMoney(payments.reduce((sum, r) => (r.packageId === p.id ? sum + r.amount : sum), 0))) : pkg.left === 0 ? t.student.packageUsedUp : t.student.packageUsed(pkg.total - pkg.left, pkg.total, pkg.left)}
                          </div>
                        </div>
                      )}
                    </div>
                    <button className="-m-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted transition active:scale-90 active:text-rose-500" onClick={() => deletePayment(p)} aria-label={t.student.deletePayment}>
                      <IconTrash className="h-4 w-4" />
                    </button>
                  </div>
                )
              }}
            </RowList>
          </Card>
        )}
      </Section>

      <AboutStudent student={student} onEdit={() => setSheet('edit')} />

      <ContactsSection student={student} />

      <StudentNotes student={student} onOpenLesson={setLesson} />

      <Section title={t.student.history}>
        {past.length === 0 ? (
          <Empty>{t.student.noHistory}</Empty>
        ) : (
          <>
            <Card className="p-0">
              <div className="divide-y divide-slate-100 dark:divide-slate-800">{past.slice(0, 8).map(pastRow)}</div>
              <Fold open={showAllLessons && past.length > 8} className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
                {past.slice(8).map(pastRow)}
              </Fold>
            </Card>
            {past.length > 8 && <ShowMore open={showAllLessons} onToggle={setShowAllLessons} more={t.common.showAll(past.length)} less={t.common.showLess} />}
          </>
        )}
      </Section>

      {ended ? (
        <div className="space-y-2">
          <div className="rounded-2xl bg-slate-200/60 p-3.5 text-center text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {student.endedAt && student.endedAt > d
              ? t.student.finishingOn(formatDayShortDated(student.endedAt))
              : t.student.finishedOn(student.endedAt && formatDayShortDated(student.endedAt))}
          </div>
          <Button variant="primary" className="w-full" onClick={() => setSheet('resume')}>
            <IconUndo className="h-4 w-4" /> {t.student.comesBack}
          </Button>
          {(student.archived || upcoming.length === 0) && (
            <Button variant="secondary" className="w-full text-muted!" onClick={toggleArchive}>
              <IconArchive className="h-4 w-4" /> {student.archived ? t.student.showInList : t.student.hide}
            </Button>
          )}
          {(student.archived || upcoming.length === 0) && (
            <Button variant="danger" size="sm" className="w-full" onClick={() => void deleteForGood()}>
              <IconTrash className="h-4 w-4" /> {t.student.deleteForGood}
            </Button>
          )}
        </div>
      ) : (
        <Button variant="secondary" className="w-full text-muted!" onClick={() => setSheet('end')}>
          {t.endStudies.button}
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

function BalanceHero({ studentId, b, price, ended, onPay }: { studentId: string; b: StudentBalance; price: number; ended: boolean; onPay: () => void }) {
  const next = price && !ended ? t.student.nextPrice(fmtMoney(price)) : undefined
  const [paid, setPaid] = useState(false)
  const [debt, setDebt] = useState(b.debtAmount)
  if (debt !== b.debtAmount) {
    setDebt(b.debtAmount)
    if (b.debtAmount === 0 && isMoment(`paid:${studentId}`)) setPaid(true)
  }
  useEffect(() => {
    if (paid) takeMoment(`paid:${studentId}`)
  }, [paid, studentId])
  let tone: string
  let label: string
  let value: ReactNode
  let sub: ReactNode
  if (b.debtAmount > 0) {
    tone = 'from-rose-700 to-pink-700 shadow-rose-500/30'
    label = t.student.unpaidLessons(lessonsWord(b.debtCount))
    value = <AnimatedMoney value={b.debtAmount} />
    sub = t.student.unpaidText
  } else if (b.prepaidLessons > 0 || b.moneyLeft > 0) {
    tone = 'from-emerald-700 to-teal-800 shadow-emerald-500/30'
    label = t.student.prepaidTitle
    // money that is not enough for a lesson, or for a student without a price
    value = b.prepaidLessons > 0 ? t.student.more(lessonsWord(b.prepaidLessons)) : fmtMoney(b.moneyLeft)
    sub = !isPriced(b, price) ? t.student.noPriceText : b.prepaidLessons === 0 ? next : [b.packageLeft ? t.student.fromPackageCount(b.packageLeft) : '', b.moneyLeft ? t.student.onBalance(fmtMoney(b.moneyLeft)) : ''].filter(Boolean).join('\u00a0· ')
  } else {
    tone = 'from-indigo-600 to-violet-700 shadow-indigo-500/30'
    label = t.student.balance
    // nothing is counted without a price, so "all paid" would mislead
    value = isPriced(b, price) ? t.student.allPaid : t.student.noPrice
    sub = isPriced(b, price) ? next : t.student.noPriceText
  }
  return (
    <div className={cx('relative animate-fade-up overflow-hidden rounded-[28px] bg-linear-to-br p-5 text-white shadow-xl [animation-delay:60ms]', tone)}>
      <div className="text-sm font-medium text-white">{label}</div>
      <div className="mt-1 text-[32px] leading-tight font-bold tracking-tight tabular-nums">{value}</div>
      {sub && <div className="mt-1 text-sm text-white">{sub}</div>}
      <button
        onClick={onPay}
        className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-white/95 text-[15px] font-semibold text-slate-900 shadow-sm transition active:scale-[0.97]"
      >
        <IconPlus className="h-5 w-5" /> {b.debtAmount === 0 && (b.prepaidLessons > 0 || b.moneyLeft > 0) ? t.student.recordOrRefund : t.student.record}
      </button>
      {paid && (
        <div
          aria-hidden="true"
          onAnimationEnd={(e) => e.target === e.currentTarget && setPaid(false)}
          className="paid-cover pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-linear-to-br from-emerald-700 to-teal-800"
        >
          <div className="paid-red absolute inset-0 bg-linear-to-br from-rose-700 to-pink-700" />
          <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" className="relative h-16 w-16">
            <circle cx="32" cy="32" r="28" strokeWidth="4" strokeOpacity="0.35" />
            <path className="paid-tick" pathLength={100} d="M20 33l9 9 16-18" strokeWidth="5" />
          </svg>
          <div className="relative text-lg font-bold">{t.student.debtPaid}</div>
        </div>
      )}
    </div>
  )
}

const PAYMENT_META: Record<PaymentKind, { icon: ReactNode; iconCls: string }> = {
  money: {
    icon: <IconWallet className="h-5 w-5" />,
    iconCls: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300',
  },
  package: {
    icon: <IconPackage className="h-5 w-5" />,
    iconCls: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300',
  },
  refund: {
    icon: <IconUndo className="h-5 w-5" />,
    iconCls: 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
  },
}

function PaymentSheet({ student, onClose, initialKind = 'money' }: { student: Student; onClose: () => void; initialKind?: PaymentKind }) {
  const { data, ledger, store, now } = useData()
  const b = ledger.byStudent.get(student.id)?.balance
  const price = currentPrice(student, today())
  const openPackages = (b?.packages ?? []).filter((p) => p.left > 0)
  const canRefund = openPackages.length > 0 || (b?.moneyLeft ?? 0) > 0

  const [saving, setSaving] = useState(false)
  const [kind, setKind] = useState<PaymentKind>(initialKind)
  const [date, setDate] = useState(today())
  const refundSuggestion = (pid: string) => String((b && refundable(b, pid)) || '')
  const [amount, setAmount] = useState(() => {
    if (initialKind === 'refund') return refundSuggestion(openPackages[0]?.paymentId ?? '')
    return String(b && b.debtAmount > 0 ? b.debtAmount : price || '')
  })
  const [count, setCount] = useState(8)
  const [packageId, setPackageId] = useState(openPackages[0]?.paymentId ?? '')
  const [note, setNote] = useState('')

  /** Lessons left in the package being typed once it has paid for those already held. */
  const packageAhead = () => {
    const draft: Payment = { id: 'draft', studentId: student.id, date: date || today(), kind: 'package', amount: 0, lessonsCount: count }
    const held = (ledger.byStudent.get(student.id)?.occurrences ?? []).filter((o) => o.charged && o.start <= now)
    return allocate([...data.payments.filter((p) => p.studentId === student.id), draft], held).packages.find((p) => p.paymentId === draft.id)!.left
  }

  const packagePrice = (n: number) => String(round(price * n) || amount)
  const changeCount = (n: number) => {
    setCount(n)
    setAmount(packagePrice(n))
  }
  const refundLeft = b ? refundable(b, packageId) : 0
  // what is left of a package is counted as of today, so its refund can't be dated before held lessons
  const lastHeld = (ledger.byStudent.get(student.id)?.occurrences ?? []).reduce((last, o) => (o.charged && o.start <= now ? datePart(o.start) : last), '')
  const tooEarly = kind === 'refund' && !!packageId && !!date && date < lastHeld
  const badDate = !date || date > today() || date < EARLIEST_START || tooEarly

  const changeKind = (k: PaymentKind) => {
    setKind(k)
    if (k === 'money') setAmount(String(b && b.debtAmount > 0 ? b.debtAmount : price || ''))
    if (k === 'package') setAmount(String(round(price * count) || ''))
    if (k === 'refund') setAmount(refundSuggestion(packageId))
  }

  const quick: { label: string; value: number }[] = []
  if (kind === 'money') {
    if (price) quick.push({ label: t.student.oneLesson, value: price })
    if (b && b.debtAmount > 0 && b.debtAmount !== price) quick.push({ label: t.student.wholeDebt, value: b.debtAmount })
    if (price) quick.push({ label: t.student.fourLessons, value: price * 4 })
  }

  const kinds = (['money', 'package', 'refund'] as PaymentKind[]).filter((k) => k !== 'refund' || canRefund)

  return (
    <Sheet title={kind === 'refund' ? t.student.recordRefund : t.student.record} subtitle={student.name} onClose={onClose}>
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
                  aria-pressed={on}
                  onClick={() => changeKind(k)}
                  className={cx(
                    'flex w-full items-center gap-3 rounded-2xl p-3 text-left ring-2 transition-all duration-200 active:scale-[0.98]',
                    on ? 'bg-indigo-50/70 ring-indigo-500 dark:bg-indigo-950/40' : 'bg-slate-50 ring-transparent dark:bg-slate-800/60',
                  )}
                >
                  <div className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl', m.iconCls)}>{m.icon}</div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[15px] font-semibold">{t.student.kinds[k].label}</div>
                    <div className="text-xs leading-snug text-muted">{t.student.kinds[k].desc}</div>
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
              <Rich text={t.student.debtHint(lessonsWord(b.debtCount), fmtMoney(b.debtAmount))} />
            </Hint>
          )}

          {kind === 'package' && b && b.debtCount > 0 && count > 0 && (
            <Hint>
              <Rich text={t.student.packageDebtHint(b.debtCount, packageAhead())} />
            </Hint>
          )}

          {kind === 'package' && (
            <Field label={t.student.howMany}>
              <div className="flex flex-wrap gap-2">
                {[4, 8, 10, 12].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={count === n}
                    onClick={() => changeCount(n)}
                    className={cx(
                      'min-h-10 min-w-12 rounded-full px-4 text-sm font-semibold transition-all active:scale-95',
                      count === n ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30' : 'bg-slate-100 dark:bg-slate-800',
                    )}
                  >
                    {n}
                  </button>
                ))}
                <MoneyInput integer value={count ? String(count) : ''} onValue={(v) => changeCount(Number(v))} className="w-20 min-h-10!" aria-label={t.student.otherCount} />
              </div>
            </Field>
          )}

          {kind === 'refund' && (
            <Field label={t.student.whatRefund}>
              <div className="space-y-2">
                {openPackages.map((p) => (
                  <button
                    key={p.paymentId}
                    type="button"
                    aria-pressed={packageId === p.paymentId}
                    onClick={() => {
                      setPackageId(p.paymentId)
                      setAmount(refundSuggestion(p.paymentId))
                    }}
                    className={cx('w-full rounded-2xl p-3 text-left text-sm ring-2 transition', packageId === p.paymentId ? 'ring-indigo-500' : 'bg-slate-50 ring-transparent dark:bg-slate-800/60')}
                  >
                    <div className="font-semibold">{t.student.packageRest(formatDayShortDated(p.date))}</div>
                    <div className="text-xs text-muted">
                      {t.student.packageRestText(lessonsWord(p.left), p.total)}
                    </div>
                  </button>
                ))}
                {(b?.moneyLeft ?? 0) > 0 && (
                  <button
                    type="button"
                    aria-pressed={packageId === ''}
                    onClick={() => {
                      setPackageId('')
                      setAmount(refundSuggestion(''))
                    }}
                    className={cx('w-full rounded-2xl p-3 text-left text-sm ring-2 transition', packageId === '' ? 'ring-indigo-500' : 'bg-slate-50 ring-transparent dark:bg-slate-800/60')}
                  >
                    <div className="font-semibold">{t.student.prepayment}</div>
                    <div className="text-xs text-muted">{t.student.onBalance(fmtMoney(b?.moneyLeft ?? 0))}</div>
                  </button>
                )}
              </div>
            </Field>
          )}

          <Field
            label={t.student.amount[kind]}
            hint={kind === 'package' && count > 0 && Number(amount) > 0 ? t.student.unitPrice(fmtMoney(Math.round((Number(amount) / count) * 100) / 100)) : undefined}
          >
            <MoneyInput value={amount} onValue={setAmount} className="text-lg font-semibold" />
          </Field>
          {quick.length > 0 && (
            <div className="-mt-2 flex flex-wrap gap-2">
              {quick.map((q) => (
                <button key={q.label} type="button" onClick={() => setAmount(String(q.value))} className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 transition active:scale-95 dark:bg-slate-800 dark:text-slate-300">
                  {q.label}{'\u00a0· '}{fmtMoney(q.value)}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <Field label={kind === 'refund' ? t.student.refundDate : t.student.paymentDate}>
              <Input type="date" min={EARLIEST_START} max={today()} value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label={t.student.comment}>
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t.student.commentPlaceholder} />
            </Field>
          </div>

          {date > today() && <Warning>{t.student.futurePayment}</Warning>}
          {!!date && date < EARLIEST_START && <Warning>{t.student.badStart}</Warning>}
          {tooEarly && date >= EARLIEST_START && <Warning>{t.student.refundTooEarly(formatDayShortDated(lastHeld))}</Warning>}
          {kind === 'refund' && !saving && Number(amount) > refundLeft && <Warning>{t.student.refundOver(fmtMoney(refundLeft))}</Warning>}
          {kind === 'refund' && !saving && !!packageId && Number(amount) > 0 && Number(amount) < refundLeft && (
            <Warning>{t.student.refundUnder(fmtMoney(refundLeft), openPackages.find((p) => p.paymentId === packageId)?.left ?? 0)}</Warning>
          )}

          <SheetAction>
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={!(Number(amount) > 0) || badDate || (kind === 'package' && !(count > 0))}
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
                setSaving(true)
                if (kind !== 'refund' && b && b.debtAmount > 0) expectMoment(`paid:${student.id}`)
                if (student.archived && !student.endedAt) void store.put('students', settleEnd(data, student, today()))
                void store.put('payments', p)
                toast(kind === 'refund' ? t.student.refundSaved : t.student.paymentSaved(fmtMoney(p.amount)))
                close()
              }}
            >
              {t.common.save}
            </Button>
          </SheetAction>
        </div>
      )}
    </Sheet>
  )
}

function EditStudentSheet({ student, onClose }: { student: Student; onClose: () => void }) {
  const { data, store, ledger, now } = useData()
  const current = currentPrice(student, today())
  const firstLesson = lessonSpan(ledger.byStudent.get(student.id)?.occurrences ?? []).first
  const firstDay = firstLesson && datePart(firstLesson.start)
  // no price was ever set: the first one is most likely meant for the lessons already held too
  const neverPriced = !student.prices.some((p) => p.amount > 0)
  const [name, setName] = useState(student.name)
  const [note, setNote] = useState(student.note ?? '')
  const [birthday, setBirthday] = useState(student.birthday ?? '')
  const [phone, setPhone] = useState(student.phone ?? '')
  const [telegram, setTelegram] = useState(student.telegram ? `@${student.telegram}` : '')
  const [price, setPrice] = useState(String(current))
  const [priceFrom, setPriceFrom] = useState(() => (neverPriced && firstDay && firstDay < today() ? firstDay : today()))
  const [cancelled, setCancelled] = useState<string[]>([])
  const priceChanged = Number(price) !== current
  const pending = student.prices.filter((p) => p.from > today() && !cancelled.includes(p.from)).sort((a, b) => a.from.localeCompare(b.from))

  return (
    <Sheet title={t.student.aboutTitle} onClose={onClose}>
      {(close) => (
        <div className="space-y-5">
          <Field label={t.student.name}>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label={t.students.birthday} hint={t.student.remindHint}>
            <Input type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t.student.phone}>
              <Input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t.common.phonePlaceholder} />
            </Field>
            <Field label={t.student.telegram}>
              <Input value={telegram} onChange={(e) => setTelegram(e.target.value)} placeholder={t.common.telegramPlaceholder} />
            </Field>
          </div>
          <Field label={t.student.short}>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t.student.shortPlaceholder} />
          </Field>
          <p className="-mt-2 text-xs text-muted">{t.student.parentsHint}</p>
          <Field label={t.students.price}>
            <MoneyInput value={price} onValue={setPrice} />
          </Field>
          {priceChanged && (
            <div className="animate-fade-up space-y-2">
              <Field label={t.student.newPriceFrom}>
                <Input type="date" min={EARLIEST_START} value={priceFrom} onChange={(e) => setPriceFrom(e.target.value)} />
              </Field>
              {!!priceFrom && priceFrom < EARLIEST_START && <Warning>{t.student.badStart}</Warning>}
              <Hint>{neverPriced ? t.student.firstPrice : t.student.oldPrice(fmtMoney(priceAt(student, addDays(priceFrom || today(), -1))))}</Hint>
            </div>
          )}
          {pending.map((p) => (
            <div key={p.from} className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
              <span>{t.student.pendingPrice(fmtMoney(p.amount), formatDayDated(p.from))}</span>
              <Button size="sm" onClick={() => setCancelled([...cancelled, p.from])}>
                {t.student.cancelPending}
              </Button>
            </div>
          ))}
          <SheetAction>
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={!name.trim() || price.trim() === '' || !Number.isFinite(Number(price)) || (priceChanged && (!priceFrom || priceFrom < EARLIEST_START))}
              onClick={async () => {
                let prices = student.prices.filter((p) => !cancelled.includes(p.from))
                if (priceChanged) prices = withPrice(prices, priceFrom, Number(price), today())
                const after = { ...data, students: data.students.map((s) => (s.id === student.id ? { ...s, prices } : s)) }
                if (!(await confirmReprice(moneyChange(data, after, now)))) return
                void store.put('students', {
                  ...migrateContacts(student),
                  name: name.trim(),
                  note: note.trim() || undefined,
                  birthday: birthday || undefined,
                  phone: phone.trim() || undefined,
                  telegram: telegramName(telegram) || undefined,
                  prices,
                })
                toast(t.common.saved)
                close()
              }}
            >
              {t.common.save}
            </Button>
          </SheetAction>
        </div>
      )}
    </Sheet>
  )
}

function AddSlotSheet({ student, onClose }: { student: Student; onClose: () => void }) {
  const { store, data, ledger, now } = useData()
  const occurrences = ledger.byStudent.get(student.id)?.occurrences ?? []
  const [subjectId, setSubjectId] = useState<string | undefined>(studentSubjects(data.schedules, student.id)[0])
  const [weekday, setWeekday] = useState<number | null>(null)
  const [time, setTime] = useState('16:00')
  const [duration, setDuration] = useState(60)
  const [from, setFrom] = useState(() => defaultSlotStart(occurrences, now))
  const secondToday = from === today() && weekday === weekdayOf(from) && hasLessonOn(occurrences, from)
  const conflicts = weekday && time && from ? slotConflicts(data, { studentId: student.id, weekday, time, duration, from }) : undefined
  const names = new Map(data.students.map((s) => [s.id, s.name]))
  const badFrom = !!from && from < EARLIEST_START

  return (
    <Sheet title={t.student.addSlotTitle} subtitle={student.name} onClose={onClose}>
      {(close) => (
        <div className="space-y-5">
          <Field label={t.student.weekday}>
            <WeekdayPicker selected={weekday ? [weekday] : []} onToggle={setWeekday} />
          </Field>
          <Field label={t.common.start}>
            <Input type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
          <Field label={t.common.duration}>
            <DurationPicker value={duration} onChange={setDuration} />
          </Field>
          <Field label={t.common.subject}>
            <SubjectPicker value={subjectId} onChange={setSubjectId} />
          </Field>
          <Field label={t.student.startingFromLabel}>
            <Input type="date" min={EARLIEST_START} value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          {from && from < today() && (
            <Warning>
              <Rich text={badFrom ? t.student.badStart : t.students.pastWarning} />
            </Warning>
          )}
          {conflicts?.duplicate ? <Warning>{t.student.duplicateSlot}</Warning> : secondToday && <Warning>{t.student.secondToday}</Warning>}
          {!!conflicts?.others.length && (
            <Warning>{t.student.slotOverlap(conflicts.others.map((s) => `${s.time} — ${names.get(s.studentId) ?? ''}`).join(', '))}</Warning>
          )}
          {(student.endedAt || student.archived) && <Warning>{t.student.slotAfterEnd}</Warning>}
          <Hint>{t.student.slotHint}</Hint>
          <SheetAction>
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={!weekday || !time || duration <= 0 || !from || badFrom || conflicts?.duplicate}
              onClick={async () => {
                const slot: Schedule = { id: newId(), studentId: student.id, weekday: weekday!, time, duration, from, subjectId }
                if (!(await confirmCharge(chargedBy(data, { ...data, schedules: [...data.schedules, slot] }, now)))) return
                void store.put('schedules', slot)
                toast(t.student.slotAdded)
                close()
              }}
            >
              {weekday ? t.student.addSlot(t.dates.everyAt(weekdayEvery(weekday), time)) : t.student.chooseDay}
            </Button>
          </SheetAction>
        </div>
      )}
    </Sheet>
  )
}
