import type { LostChange } from '../data/lostChanges'
import { datePart, formatDayDated, timePart, weekdayEvery } from '../domain/dates'
import { openTopics } from '../domain/goals'
import type { AppData, Break, Goal, Lesson, Note, Payment, Schedule, Student, Subject } from '../domain/types'
import { t } from '../i18n'
import { fmtMoney } from '../ui/format'

/** Enough of a record to find it: whose it is, what it is and when. */
function what({ collection, doc }: LostChange, data: AppData): string {
  const owner = (doc as { studentId?: string }).studentId
  const student = data.students.find((s) => s.id === owner)?.name
  const kind = t.failure.record[collection]
  const own = {
    // by the name the user sees now, which may be the very change that was not applied
    students: () => [data.students.find((s) => s.id === doc.id)?.name ?? (doc as Student).name],
    subjects: () => [kind, (doc as Subject).name],
    lessons: () => [kind, formatDayDated(datePart((doc as Lesson).start)), timePart((doc as Lesson).start)],
    schedules: () => [kind, t.dates.everyAt(weekdayEvery((doc as Schedule).weekday), (doc as Schedule).time)],
    payments: () => [kind, fmtMoney((doc as Payment).amount), formatDayDated((doc as Payment).date)],
    breaks: () => [kind, formatDayDated((doc as Break).from)],
    notes: () => [kind, `“${(doc as Note).text.slice(0, 40)}${(doc as Note).text.length > 40 ? '…' : ''}”`],
    goals: () => [kind, `“${(doc as Goal).title}”`],
  }[collection]()
  return [student, ...own].filter(Boolean).join(', ')
}

export function lostChangeText(change: LostChange, data: AppData): string {
  const name = what(change, data)
  if (change.reason !== 'changed') {
    const text = t.conflicts[change.reason](name)
    // they may have come from a goal reached here and be nowhere else now
    const topics = change.reason === 'deleted' && change.collection === 'goals' ? openTopics(change.doc as Goal) : []
    return topics.length > 0 ? `${text} ${t.conflicts.topicsGone(topics.map((x) => x.title).join(', '))}` : text
  }
  // a part may be one of a list: `prices/2026-01-01`
  const parts = new Set(change.parts.map((p) => t.conflicts.part[p.split('/', 1)[0]] ?? t.conflicts.other))
  return t.conflicts.changed(name, [...parts].join(', '))
}
