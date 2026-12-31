import { tidy } from '../i18n/tidy'
import { useMemo } from 'react'
import { NameLine } from './TrialTag'
import { useData } from '../data/useData'
import { addDays, datePart, formatDayMedium, parseDate, timePart } from '../domain/dates'
import type { Occurrence } from '../domain/occurrences'
import { t } from '../i18n'
import { IconChevronRight, IconClock } from '../ui/icons'
import { Avatar } from '../ui/kit'

function minutesBetween(a: string, b: string) {
  return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 60000)
}

function inWords(min: number) {
  if (min < 1) return t.next.now
  if (min < 60) return t.next.inMinutes(min)
  const h = Math.floor(min / 60)
  const m = min % 60
  if (h < 24) return t.next.inHours(h, m)
  return null
}

/**
 * The lesson happening right now (with progress) or the next one, across all students.
 * Tapping opens it; tapping the date jumps the calendar to that day.
 */
export function NextLessonCard({ onOpen, onGoTo }: { onOpen: (o: Occurrence) => void; onGoTo: (date: string) => void }) {
  const { data, ledger, now } = useData()

  const { current, next } = useMemo(() => {
    const all: Occurrence[] = []
    for (const sl of ledger.byStudent.values()) {
      if (sl.student.archived) continue
      for (const o of sl.occurrences) {
        if (o.status === 'cancelled' || o.status === 'missed' || o.effectiveStatus === 'paused') continue
        if (o.end > now) all.push(o)
      }
    }
    all.sort((a, b) => a.start.localeCompare(b.start))
    const current = all.find((o) => o.start <= now && now < o.end)
    const next = all.find((o) => o.start > now)
    return { current, next }
  }, [ledger, now])

  const o = current ?? next
  if (!o) return null
  const student = data.students.find((s) => s.id === o.studentId)
  const subject = data.subjects.find((s) => s.id === o.subjectId)
  const todayDate = datePart(now)
  const d = datePart(o.start)

  let when: string
  if (current) {
    when = t.next.left(minutesBetween(now, o.end), timePart(o.end))
  } else {
    const rel = inWords(minutesBetween(now, o.start))
    const dayWord = d === todayDate ? t.common.today : d === addDays(todayDate, 1) ? t.common.tomorrow : formatDayMedium(d)
    const soon = minutesBetween(now, o.start) <= 180
    when = `${t.next.at(dayWord, timePart(o.start))}${rel && soon ? `\u00a0· ${rel}` : ''}`
  }
  const progress = current ? Math.min(100, Math.max(0, (minutesBetween(o.start, now) / o.duration) * 100)) : 0

  return (
    <div className="animate-fade-up overflow-hidden rounded-[28px] bg-linear-to-br from-indigo-600 via-violet-600 to-fuchsia-700 text-white shadow-xl shadow-indigo-500/25">
      <button onClick={() => onOpen(o)} className="flex w-full items-center gap-3 p-4 text-left transition active:scale-[0.99]">
        <div className="relative">
          {student && <Avatar name={student.name} size={48} />}
          {current && (
            <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-300 opacity-75" />
              <span className="relative inline-flex h-3.5 w-3.5 rounded-full border-2 border-white bg-emerald-400" />
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold tracking-wide text-white uppercase">{current ? t.next.current : t.next.upcoming}</div>
          <NameLine name={student?.name} studentId={student?.id} className="text-lg leading-tight font-bold" />
          <div className="mt-0.5 flex items-center gap-1.5 text-sm text-white">
            <IconClock className="h-4 w-4 shrink-0" />
            <span className="min-w-0 wrap-anywhere">{when}</span>
          </div>
        </div>
        <IconChevronRight className="h-5 w-5 shrink-0 text-white" />
      </button>
      {current ? (
        <div className="px-4 pb-4">
          <div className="h-1.5 overflow-hidden rounded-full bg-white/25">
            <div className="h-full rounded-full bg-white transition-[width] duration-1000" style={{ width: `${progress}%` }} />
          </div>
        </div>
      ) : (
        (subject || d !== todayDate) && (
          <div className="flex items-center justify-between gap-2 px-4 pb-3.5">
            {subject && <span className="rounded-full bg-black/20 px-2.5 py-0.5 text-xs font-semibold">{tidy(subject.name)}</span>}
            {d !== todayDate && (
              <button onClick={() => onGoTo(d)} className="ml-auto rounded-full bg-black/20 px-3 py-1 text-xs font-semibold transition active:scale-95">
                {t.next.show(parseDate(d).getDate())}
              </button>
            )}
          </div>
        )
      )}
    </div>
  )
}
