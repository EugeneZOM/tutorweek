import { useMemo, useState } from 'react'
import { TrialTag } from './TrialTag'
import { useData } from '../data/useData'
import { formatPeriod, periodPhrase, periodRange, shiftPeriod, today, type Period } from '../domain/dates'
import { buildLedger, financeSummary } from '../domain/ledger'
import type { FinanceSummary, SubjectSplit } from '../domain/ledger'
import type { Subject } from '../domain/types'
import { cx, fmtMoney, lessonsWord } from '../ui/format'
import { SUBJECT_COLORS } from '../ui/subjectColors'
import { IconChevronLeft, IconChevronRight } from '../ui/icons'
import { AnimatedMoney, Avatar, Card, Empty, InfoTitle, Section, Segmented } from '../ui/kit'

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
  const t = today()
  const isPast = to < t
  const isCurrent = from <= t && t <= to
  const phrase = periodPhrase(period, anchor)

  const shift = (step: number) => {
    setDir(step > 0 ? 'right' : 'left')
    setAnchor(shiftPeriod(period, anchor, step))
  }

  return (
    <div className="space-y-5">
      <header className="animate-fade-up px-1">
        <div className="text-sm font-medium text-slate-500 dark:text-slate-400">Скільки ви заробляєте</div>
        <h1 className="text-[28px] leading-tight font-bold tracking-tight">Фінанси</h1>
      </header>

      <Segmented
        value={period}
        onChange={(p) => {
          setDir(null)
          setPeriod(p)
          setAnchor(today())
        }}
        options={[
          { value: 'week', label: 'Тиждень' },
          { value: 'month', label: 'Місяць' },
          { value: 'year', label: 'Рік' },
        ]}
      />

      <div className="flex items-center justify-between">
        <button className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-slate-500 shadow-sm ring-1 ring-slate-900/5 transition active:scale-90 dark:bg-slate-900" onClick={() => shift(-1)} aria-label="Попередній період">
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
          <div className={cx('text-xs', isCurrent ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400')}>
            {isCurrent ? 'зараз' : 'натисніть, щоб повернутися'}
          </div>
        </button>
        <button className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-slate-500 shadow-sm ring-1 ring-slate-900/5 transition active:scale-90 dark:bg-slate-900" onClick={() => shift(1)} aria-label="Наступний період">
          <IconChevronRight className="h-5 w-5" />
        </button>
      </div>

      <div key={`${period}-${from}`} className={cx('space-y-3', dir === 'right' ? 'animate-slide-from-right' : dir === 'left' ? 'animate-slide-from-left' : 'animate-fade-up')}>
        <div className="grid rounded-[28px] bg-linear-to-br from-indigo-500 via-violet-500 to-fuchsia-500 p-5 text-white shadow-xl shadow-indigo-500/25">
          <InfoTitle
            light
            title={`Отримано грошей ${phrase}`}
            info="Усі оплати від учнів з датою в цьому періоді (мінус повернення). Те, що реально надійшло вам."
          />
          <div className="mt-1 text-[36px] leading-tight font-bold tracking-tight tabular-nums">
            <AnimatedMoney value={f.received} />
          </div>
        </div>

        <Card delay={1}>
          <InfoTitle
            title={`Заробіток ${phrase}`}
            info="Вартість занять у цьому періоді — незалежно від того, коли за них заплатили. Для пакета рахується ціна одного заняття в пакеті. Скасовані заняття, пропуски й канікули не враховуються."
          />
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-[28px] font-bold tracking-tight tabular-nums">
              <AnimatedMoney value={f.earned} />
            </span>
            {f.plannedCount > 0 && <span className="text-sm text-slate-500 dark:text-slate-400">із {fmtMoney(f.forecastEarned)}</span>}
          </div>
          {f.forecastEarned > 0 && (
            <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-linear-to-r from-emerald-400 to-emerald-500 transition-[width] duration-700 ease-(--ease-out-soft)"
                style={{ width: `${Math.min(100, (f.earned / f.forecastEarned) * 100)}%` }}
              />
            </div>
          )}
          <div className="mt-3 space-y-1.5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                Проведено {lessonsWord(f.givenCount)}
              </span>
              <span className="font-semibold tabular-nums">{fmtMoney(f.earned)}</span>
            </div>
            {!isPast && (
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-200 dark:bg-slate-700" />
                  Ще заплановано {lessonsWord(f.plannedCount)}
                </span>
                <span className="font-semibold tabular-nums text-slate-500">{fmtMoney(f.forecastEarned - f.earned)}</span>
              </div>
            )}
            {f.skippedCount > 0 && (
              <div className="flex items-center gap-2 text-slate-400">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-slate-300 dark:border-slate-600" />
                <span>
                  Скасовано / пропуск: {lessonsWord(f.skippedCount)} <span className="text-xs">(не рахуються)</span>
                </span>
              </div>
            )}
            {f.pausedCount > 0 && (
              <div className="flex items-center gap-2 text-slate-400">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-dashed border-sky-300" />
                <span>
                  Канікули / відпустка: {lessonsWord(f.pausedCount)} <span className="text-xs">(не рахуються)</span>
                </span>
              </div>
            )}
            {!isPast && f.plannedCount > 0 && (
              <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-1.5 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">Буде разом, якщо все відбудеться</span>
                <span className="font-bold tabular-nums">{fmtMoney(f.forecastEarned)}</span>
              </div>
            )}
          </div>
        </Card>

        <GapCard f={f} period={period} />

        {!isPast && f.plannedCount > 0 && (
          <Card delay={2}>
            <InfoTitle
              title={`Ще мають заплатити ${phrase}`}
              info="Майбутні заняття в цьому періоді, за які учні ще не заплатили наперед. Борги за минулі заняття — окремо, нижче."
            />
            <div className="mt-1 text-2xl font-bold tracking-tight tabular-nums">
              <AnimatedMoney value={f.expectedIncome} />
            </div>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {f.expectedIncome > 0 ? 'за заплановані заняття, які ще не оплачені наперед' : 'усі заплановані заняття вже оплачені наперед'}
            </div>
          </Card>
        )}
      </div>

      {data.subjects.length > 0 && f.bySubject.length > 0 && <SubjectSplitCard split={f.bySubject} subjects={data.subjects} phrase={phrase} />}

      <Section
        title="Хто зараз винен"
        action={f.debtTotal > 0 && <span className="font-bold text-rose-600 tabular-nums dark:text-rose-400">{fmtMoney(f.debtTotal)}</span>}
      >
        {f.debtors.length === 0 ? (
          <Empty title="Боргів немає 🎉">Усі проведені заняття оплачені.</Empty>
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
                  <span className="block truncate font-semibold">{d.student.name} <TrialTag studentId={d.student.id} /></span>
                  <span className="text-xs text-slate-500">не оплачено {lessonsWord(d.count)}</span>
                </span>
                <span className="font-bold text-rose-600 tabular-nums dark:text-rose-400">{fmtMoney(d.amount)}</span>
                <IconChevronRight className="h-4 w-4 text-slate-300" />
              </button>
            ))}
          </Card>
        )}
        <p className="px-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Заняття, час яких уже минув, рахуються проведеними, якщо їх не позначено як скасовані чи пропуск.
        </p>
      </Section>
    </div>
  )
}

function SubjectSplitCard({ split, subjects, phrase }: { split: SubjectSplit[]; subjects: Subject[]; phrase: string }) {
  const byId = new Map(subjects.map((s) => [s.id, s]))
  const total = split.reduce((s, x) => s + x.earned + x.planned, 0) || 1
  return (
    <Section title={`За предметами ${phrase}`}>
      <Card className="space-y-3">
        <div className="flex h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          {split.map((x) => {
            const subj = byId.get(x.subjectId)
            return (
              <div
                key={x.subjectId}
                className={cx('h-full transition-[width] duration-700 first:rounded-l-full last:rounded-r-full', subj ? SUBJECT_COLORS[subj.color].dot : 'bg-slate-300 dark:bg-slate-600')}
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
                  <span className="block truncate font-medium">{subj?.name ?? 'Без предмета'}</span>
                  <span className="block text-xs text-slate-400">{lessonsWord(x.count)}</span>
                </span>
                <span className="text-right">
                  <span className="font-semibold tabular-nums">{fmtMoney(x.earned)}</span>
                  {x.planned > 0 && <span className="block text-xs text-slate-400 tabular-nums">+ {fmtMoney(x.planned)} заплановано</span>}
                </span>
              </div>
            )
          })}
        </div>
      </Card>
    </Section>
  )
}

const PERIOD_THIS: Record<Period, { gen: string; loc: string }> = {
  week: { gen: 'цього тижня', loc: 'в цьому ж тижні' },
  month: { gen: 'цього місяця', loc: 'в цьому ж місяці' },
  year: { gen: 'цього року', loc: 'в цьому ж році' },
}

/** Explains why "received" differs from "earned" for the period. Collapsed by default. */
function GapCard({ f, period }: { f: FinanceSummary; period: Period }) {
  const [open, setOpen] = useState(false)
  const g = f.gap
  if (Math.abs(f.received - f.earned) < 1 || (f.earned === 0 && f.received === 0)) return null
  const t = PERIOD_THIS[period]
  const parts = [
    { key: 'before', label: 'оплачено раніше (наперед, пакети)', value: g.paidBefore, cls: 'bg-sky-400' },
    { key: 'within', label: `оплачено ${t.loc}`, value: g.paidWithin, cls: 'bg-emerald-500' },
    { key: 'after', label: 'оплачено пізніше', value: g.paidAfter, cls: 'bg-violet-400' },
    { key: 'unpaid', label: 'ще не оплачено', value: g.unpaid, cls: 'bg-rose-400' },
  ].filter((p) => p.value > 0)
  const total = parts.reduce((s, p) => s + p.value, 0) || 1
  const other = Math.max(0, g.receivedForOther)

  return (
    <Card delay={2} className="p-0!">
      <button className="flex w-full items-center justify-between gap-2 px-4 py-3.5 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>
          <span className="block text-[15px] font-semibold">Чому суми різні?</span>
          <span className="block text-xs text-slate-500 dark:text-slate-400">
            {f.received < f.earned ? 'Отримано менше, ніж заробіток' : 'Отримано більше, ніж заробіток'} на {fmtMoney(Math.abs(f.received - f.earned))}
          </span>
        </span>
        <IconChevronRight className={cx('h-5 w-5 shrink-0 text-slate-400 transition-transform duration-300', open && 'rotate-90')} />
      </button>
      {open && (
        <div className="animate-fade-in space-y-4 px-4 pb-4">
          <p className="text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
            <b>Отримано</b> — гроші за датою оплати. <b>Заробіток</b> — заняття за датою заняття. За одне й те саме заняття можуть заплатити раніше,
            пізніше або ще не заплатити.
          </p>
          {f.earned > 0 && (
            <div className="space-y-2">
              <div className="text-[13px] font-semibold">Заняття {t.gen} на {fmtMoney(f.earned)}:</div>
              <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                {parts.map((p) => (
                  <div key={p.key} className={cx('h-full', p.cls)} style={{ width: `${(p.value / total) * 100}%` }} />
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
          {f.received > 0 && (
            <div className="space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="text-[13px] font-semibold">Отримані {t.gen} {fmtMoney(f.received)}:</div>
              <div className="flex items-center justify-between gap-2 text-sm">
                <span>за заняття {t.gen}</span>
                <span className="shrink-0 font-semibold whitespace-nowrap tabular-nums">{fmtMoney(g.paidWithin)}</span>
              </div>
              {other > 0 && (
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span>наперед за наступні заняття або за старі борги</span>
                  <span className="shrink-0 font-semibold whitespace-nowrap tabular-nums">{fmtMoney(other)}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  )
}
