import { useMemo, useState } from 'react'
import { NameLine } from './TrialTag'
import { useData } from '../data/useData'
import { formatPeriod, periodPhrase, periodRange, shiftPeriod, today, type Period } from '../domain/dates'
import { buildLedger, financeSummary } from '../domain/ledger'
import type { FinanceSummary, SubjectSplit } from '../domain/ledger'
import type { Subject } from '../domain/types'
import { t } from '../i18n'
import { Rich } from '../ui/Rich'
import { cx, fmtMoney, lessonsWord } from '../ui/format'
import { SUBJECT_COLORS } from '../ui/subjectColors'
import { IconChevronLeft, IconChevronRight } from '../ui/icons'
import { AnimatedMoney, Avatar, Card, Empty, Fold, InfoTitle, Section, Segmented } from '../ui/kit'
import { PiggyScene } from '../ui/scenes'
import { useSwipe } from '../ui/swipe'

export function FinanceView({ onOpenStudent }: { onOpenStudent: (id: string) => void }) {
  const { data, ledger, now } = useData()
  const [period, setPeriod] = useState<Period>('month')
  const [anchor, setAnchor] = useState(today)
  const [dir, setDir] = useState<'left' | 'right' | null>(null)
  const { from, to } = periodRange(period, anchor)

  // the default ledger looks ~3 months ahead; extend it when viewing a later period
  const beyond = to > ledger.horizon ? `${to}` : null
  const fullLedger = useMemo(() => (beyond ? buildLedger(data, now, beyond) : ledger), [data, now, beyond, ledger])
  const f = financeSummary(data, fullLedger, from, to)
  const todayDate = today()
  const isPast = to < todayDate
  const isCurrent = from <= todayDate && todayDate <= to
  const phrase = periodPhrase(period, anchor)

  const shift = (step: number) => {
    setDir(step > 0 ? 'right' : 'left')
    setAnchor(shiftPeriod(period, anchor, step))
  }
  const swipe = useSwipe(shift)

  return (
    <div className="space-y-5">
      <header className="animate-fade-up px-1">
        <div className="text-sm font-medium text-muted">{t.finance.subtitle}</div>
        <h1 className="text-[28px] leading-tight font-bold tracking-tight">{t.finance.title}</h1>
      </header>

      <Segmented
        value={period}
        onChange={(p) => {
          setDir(null)
          setPeriod(p)
          setAnchor(today())
        }}
        options={[
          { value: 'week', label: t.finance.week },
          { value: 'month', label: t.finance.month },
          { value: 'year', label: t.finance.year },
        ]}
      />

      <div {...swipe.handlers} className="touch-pan-y touch-pinch-zoom space-y-5">
        <div className="flex items-center justify-between">
          <button className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-muted shadow-sm ring-1 ring-slate-900/5 transition active:scale-90 dark:bg-slate-900" onClick={() => shift(-1)} aria-label={t.finance.prev}>
            <IconChevronLeft className="h-5 w-5" />
          </button>
          <button
            className="text-center"
            onClick={() => {
              setDir(null)
              setAnchor(today())
            }}
          >
            <div className="font-bold first-letter:uppercase">{formatPeriod(period, anchor)}</div>
            <div className={cx('text-xs', isCurrent ? 'text-indigo-600 dark:text-indigo-400' : 'text-muted')}>
              {isCurrent ? t.finance.now : t.finance.tapToReturn}
            </div>
          </button>
          <button className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-muted shadow-sm ring-1 ring-slate-900/5 transition active:scale-90 dark:bg-slate-900" onClick={() => shift(1)} aria-label={t.finance.next}>
            <IconChevronRight className="h-5 w-5" />
          </button>
        </div>

        <div ref={swipe.moving}>
          <div key={`${period}-${from}`} className={cx('space-y-3', dir === 'right' ? 'animate-slide-from-right' : dir === 'left' ? 'animate-slide-from-left' : 'animate-fade-up')}>
            <div className="grid rounded-[28px] bg-linear-to-br from-indigo-600 via-violet-600 to-fuchsia-700 p-5 text-white shadow-xl shadow-indigo-500/25">
              <InfoTitle
                light
                title={t.finance.received(phrase)}
                info={t.finance.receivedInfo}
              />
              <div className="mt-1 text-[36px] leading-tight font-bold tracking-tight tabular-nums">
                <AnimatedMoney value={f.received} />
              </div>
            </div>

            <Card delay={1}>
              <InfoTitle
                title={t.finance.earned(phrase)}
                info={t.finance.earnedInfo}
              />
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-[28px] font-bold tracking-tight tabular-nums">
                  <AnimatedMoney value={f.earned} />
                </span>
                {f.plannedCount > 0 && <span className="text-sm text-muted">{t.finance.outOf(fmtMoney(f.forecastEarned))}</span>}
              </div>
              {f.forecastEarned > 0 && (
                <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full animate-grow rounded-full bg-linear-to-r from-emerald-400 to-emerald-500 transition-[width] duration-700 ease-(--ease-out-soft)"
                    style={{ width: `${Math.min(100, (f.earned / f.forecastEarned) * 100)}%` }}
                  />
                </div>
              )}
              <div className="mt-3 space-y-1.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                    {t.finance.given(lessonsWord(f.givenCount))}
                  </span>
                  <span className="font-semibold tabular-nums">{fmtMoney(f.earned)}</span>
                </div>
                {!isPast && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-slate-200 dark:bg-slate-700" />
                      {t.finance.stillPlanned(lessonsWord(f.plannedCount))}
                    </span>
                    <span className="font-semibold tabular-nums text-muted">{fmtMoney(f.forecastEarned - f.earned)}</span>
                  </div>
                )}
                {f.skippedCount > 0 && (
                  <div className="flex items-center gap-2 text-muted">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-slate-300 dark:border-slate-600" />
                    <span>
                      {t.finance.skipped(lessonsWord(f.skippedCount))} <span className="text-xs">{t.finance.notCounted}</span>
                    </span>
                  </div>
                )}
                {f.pausedCount > 0 && (
                  <div className="flex items-center gap-2 text-muted">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-dashed border-sky-300" />
                    <span>
                      {t.finance.paused(lessonsWord(f.pausedCount))} <span className="text-xs">{t.finance.notCounted}</span>
                    </span>
                  </div>
                )}
                {!isPast && f.plannedCount > 0 && (
                  <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-1.5 dark:border-slate-800">
                    <span className="text-muted">{t.finance.total}</span>
                    <span className="font-bold tabular-nums">{fmtMoney(f.forecastEarned)}</span>
                  </div>
                )}
              </div>
            </Card>

            <GapCard f={f} />

            {!isPast && f.plannedCount > 0 && (
              <Card delay={2}>
                <InfoTitle
                  title={t.finance.expected(phrase)}
                  info={t.finance.expectedInfo}
                />
                <div className="mt-1 text-2xl font-bold tracking-tight tabular-nums">
                  <AnimatedMoney value={f.expectedIncome} />
                </div>
                <div className="mt-0.5 text-xs text-muted">
                  {f.expectedIncome > 0 ? t.finance.expectedSome : t.finance.expectedNone}
                </div>
              </Card>
            )}
          </div>
        </div>

        {data.subjects.length > 0 && f.bySubject.length > 0 && <SubjectSplitCard split={f.bySubject} subjects={data.subjects} phrase={phrase} />}

        <Section
          title={t.finance.debtors}
          action={f.debtTotal > 0 && <span className="font-bold text-rose-700 dark:text-rose-400 tabular-nums dark:text-rose-400">{fmtMoney(f.debtTotal)}</span>}
        >
          {f.debtors.length === 0 ? (
            <Empty scene={<PiggyScene />} title={t.finance.noDebtTitle}>{t.finance.noDebtText}</Empty>
          ) : (
            <Card className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
              {f.debtors.map((d, i) => (
                <button
                  key={d.student.id}
                  style={{ animationDelay: `${i * 45}ms` }}
                  className="flex w-full animate-fade-up items-center gap-3 px-4 py-3 text-left transition active:bg-slate-50 dark:active:bg-slate-800"
                  onClick={() => onOpenStudent(d.student.id)}
                >
                  <Avatar name={d.student.name} size={36} />
                  <span className="min-w-0 flex-1">
                    <NameLine name={d.student.name} studentId={d.student.id} className="font-semibold" />
                    <span className="text-xs text-muted">{t.finance.owes(lessonsWord(d.count))}</span>
                  </span>
                  <span className="font-bold text-rose-700 dark:text-rose-400 tabular-nums dark:text-rose-400">{fmtMoney(d.amount)}</span>
                  <IconChevronRight className="h-4 w-4 text-slate-300" />
                </button>
              ))}
            </Card>
          )}
          <p className="px-1 text-xs leading-relaxed text-muted">
            {t.finance.autoDone}
          </p>
        </Section>
      </div>
    </div>
  )
}

function SubjectSplitCard({ split, subjects, phrase }: { split: SubjectSplit[]; subjects: Subject[]; phrase: string }) {
  const byId = new Map(subjects.map((s) => [s.id, s]))
  const total = split.reduce((s, x) => s + x.earned + x.planned, 0) || 1
  return (
    <Section title={t.finance.bySubject(phrase)}>
      <Card className="space-y-3">
        <div className="flex h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          {split.map((x) => {
            const subj = byId.get(x.subjectId)
            return (
              <div
                key={x.subjectId}
                className={cx('h-full animate-grow transition-[width] duration-700 first:rounded-l-full last:rounded-r-full', subj ? SUBJECT_COLORS[subj.color].dot : 'bg-slate-300 dark:bg-slate-600')}
                style={{ width: `${((x.earned + x.planned) / total) * 100}%` }}
              />
            )
          })}
        </div>
        <div className="space-y-2">
          {split.map((x) => {
            const subj = byId.get(x.subjectId)
            return (
              <div key={x.subjectId} className="flex items-start gap-2.5 text-sm">
                <span className={cx('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', subj ? SUBJECT_COLORS[subj.color].dot : 'bg-slate-300 dark:bg-slate-600')} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{subj?.name ?? t.finance.noSubject}</span>
                  <span className="block text-xs text-muted">{lessonsWord(x.count)}</span>
                </span>
                <span className="text-right">
                  <span className="font-semibold tabular-nums">{fmtMoney(x.earned)}</span>
                  {x.planned > 0 && <span className="block text-xs text-muted tabular-nums">{t.finance.plusPlanned(fmtMoney(x.planned))}</span>}
                </span>
              </div>
            )
          })}
        </div>
      </Card>
    </Section>
  )
}

/** Explains why "received" differs from "earned" for the period. Collapsed by default. */
function GapCard({ f }: { f: FinanceSummary }) {
  const [open, setOpen] = useState(false)
  const g = f.gap
  if (Math.abs(f.received - f.earned) < 1 || (f.earned === 0 && f.received === 0)) return null
  const parts = [
    { key: 'before', label: t.finance.gap.paidBefore, value: g.paidBefore, cls: 'bg-sky-400' },
    { key: 'within', label: t.finance.gap.paidWithin, value: g.paidWithin, cls: 'bg-emerald-500' },
    { key: 'after', label: t.finance.gap.paidAfter, value: g.paidAfter, cls: 'bg-violet-400' },
    { key: 'unpaid', label: t.finance.gap.unpaid, value: g.unpaid, cls: 'bg-rose-400' },
  ].filter((p) => p.value > 0)
  const total = parts.reduce((s, p) => s + p.value, 0) || 1
  const other = Math.max(0, g.receivedForOther)

  return (
    <Card delay={2} className="p-0!">
      <button className="flex w-full items-center justify-between gap-2 px-4 py-3.5 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>
          <span className="block text-[15px] font-semibold">{t.finance.gap.title}</span>
          <span className="block text-xs text-muted">
            {(f.received < f.earned ? t.finance.gap.less : t.finance.gap.more)(fmtMoney(Math.abs(f.received - f.earned)))}
          </span>
        </span>
        <IconChevronRight className={cx('h-5 w-5 shrink-0 text-muted transition-transform duration-300', open && 'rotate-90')} />
      </button>
      <Fold open={open}>
        <div className="space-y-4 px-4 pb-4">
          <p className="text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
            <Rich text={t.finance.gap.explain} />
          </p>
          {f.earned > 0 && (
            <div className="space-y-2">
              <div className="text-[13px] font-semibold">{t.finance.gap.lessonsOf(fmtMoney(f.earned))}</div>
              <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                {parts.map((p) => (
                  <div key={p.key} className={cx('h-full animate-grow', p.cls)} style={{ width: `${(p.value / total) * 100}%` }} />
                ))}
              </div>
              {parts.map((p) => (
                <div key={p.key} className="flex items-center justify-between gap-2 text-sm">
                  <span className="flex items-center gap-2">
                    <span className={cx('h-2.5 w-2.5 shrink-0 rounded-full', p.cls)} />
                    {p.label}
                  </span>
                  <span className="shrink-0 font-semibold whitespace-nowrap tabular-nums">{fmtMoney(p.value)}</span>
                </div>
              ))}
            </div>
          )}
          {(f.received > 0 || g.refunded > 0) && (
            <div className="space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="text-[13px] font-semibold">{t.finance.gap.receivedOf(fmtMoney(f.received))}</div>
              <div className="flex items-center justify-between gap-2 text-sm">
                <span>{t.finance.gap.forLessons}</span>
                <span className="shrink-0 font-semibold whitespace-nowrap tabular-nums">{fmtMoney(g.paidWithin)}</span>
              </div>
              {other > 0 && (
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span>{t.finance.gap.forOther}</span>
                  <span className="shrink-0 font-semibold whitespace-nowrap tabular-nums">{fmtMoney(other)}</span>
                </div>
              )}
              {g.refunded > 0 && (
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span>{t.finance.gap.refunded}</span>
                  <span className="shrink-0 font-semibold whitespace-nowrap tabular-nums">−{fmtMoney(g.refunded)}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </Fold>
    </Card>
  )
}
