import { tidy } from '../i18n/tidy'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useData } from '../data/useData'
import { newId } from '../data/store'
import { datePart, formatDayShort, nowStr, timePart } from '../domain/dates'
import type { Occurrence } from '../domain/occurrences'
import type { Note, Student } from '../domain/types'
import { t } from '../i18n'
import { confirmAction, cx, toast } from '../ui/format'
import { IconCalendar, IconChevronLeft, IconNote, IconSearch, IconTrash } from '../ui/icons'
import { Avatar, Button, Card, Empty, Fold, Input, Section, Sheet, SheetAction, ShowMore } from '../ui/kit'
import { MagnifierScene, PencilScene } from '../ui/scenes'
import { RowList } from '../ui/RowList'
import { LessonSheet } from './LessonSheet'

/** A note shown in a feed: a free note or a lesson's note. */
type FeedItem = { id: string; at: string } & ({ kind: 'note'; note: Note } | { kind: 'lesson'; lesson: Occurrence })

function useFeed(studentId?: string | null) {
  const { data, ledger } = useData()
  return useMemo(() => {
    const items: FeedItem[] = []
    for (const n of data.notes) {
      if (studentId === undefined || (studentId === null ? !n.studentId : n.studentId === studentId)) items.push({ id: n.id, kind: 'note', at: n.date, note: n })
    }
    if (studentId !== null) {
      for (const sl of ledger.byStudent.values()) {
        if (studentId !== undefined && sl.student.id !== studentId) continue
        for (const o of sl.occurrences) if (o.note) items.push({ id: o.id, kind: 'lesson', at: o.start, lesson: o })
      }
    }
    return items.sort((a, b) => b.at.localeCompare(a.at))
  }, [data.notes, ledger, studentId])
}

function whenText(at: string) {
  return tidy(`${formatDayShort(datePart(at))} ${at.slice(0, 4) !== nowStr().slice(0, 4) ? at.slice(0, 4) + ' ' : ''}· ${timePart(at)}`)
}

/** Textarea + button to add a note. */
function Composer({ studentId, placeholder }: { studentId?: string; placeholder: string }) {
  const { store, noteDrafts } = useData()
  const [text, setText] = useState(() => noteDrafts.get(studentId ?? '') ?? '')
  const ref = useRef<HTMLTextAreaElement>(null)
  const type = (value: string) => {
    setText(value)
    noteDrafts.set(studentId ?? '', value)
  }
  useLayoutEffect(() => {
    const field = ref.current!
    field.style.height = 'auto'
    field.style.height = `${field.scrollHeight}px`
  }, [text])
  const add = () => {
    if (!text.trim()) return
    void store.put('notes', { id: newId(), studentId, date: nowStr(), text: text.trim() } satisfies Note)
    type('')
    toast(t.notes.added)
  }
  return (
    <Card className="space-y-2 p-3!">
      <textarea
        ref={ref}
        value={text}
        onChange={(e) => type(e.target.value)}
        rows={2}
        placeholder={placeholder}
        className="block w-full resize-none rounded-2xl bg-slate-50 px-3.5 py-3 text-base outline-none focus:bg-white focus:ring-4 focus:ring-indigo-500/10 dark:bg-slate-800"
      />
      {text.trim() && (
        <div className="flex animate-fade-in justify-end">
          <Button variant="primary" size="sm" onClick={add}>
            {t.notes.add}
          </Button>
        </div>
      )}
    </Card>
  )
}

function FeedRow({ item, showStudent, onOpenNote, onOpenLesson }: { item: FeedItem; showStudent?: boolean; onOpenNote: (n: Note) => void; onOpenLesson: (o: Occurrence) => void }) {
  const { data } = useData()
  const sid = item.kind === 'note' ? item.note.studentId : item.lesson.studentId
  const student = sid ? data.students.find((s) => s.id === sid) : undefined
  return (
    <button
      onClick={() => (item.kind === 'note' ? onOpenNote(item.note) : onOpenLesson(item.lesson))}
      className="flex w-full gap-3 px-4 py-3 text-left transition active:bg-slate-50 dark:active:bg-slate-800"
    >
      {showStudent ? (
        student ? <Avatar name={student.name} size={32} /> : <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-muted dark:bg-slate-800"><IconNote className="h-4 w-4" /></div>
      ) : (
        <div className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-xl', item.kind === 'lesson' ? 'bg-indigo-50 text-indigo-500 dark:bg-indigo-950' : 'bg-amber-50 text-amber-500 dark:bg-amber-950')}>
          {item.kind === 'lesson' ? <IconCalendar className="h-4 w-4" /> : <IconNote className="h-4 w-4" />}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="text-xs text-muted">
          {showStudent && <span className="font-semibold text-slate-700 dark:text-slate-200">{student?.name ?? t.notes.general}{'\u00a0· '}</span>}
          {item.kind === 'lesson' ? t.notes.ofLesson(formatDayShort(datePart(item.at)), timePart(item.at)) : whenText(item.at)}
        </div>
        <div className="mt-0.5 text-[15px] leading-snug whitespace-pre-wrap">{tidy((item.kind === 'note' ? item.note.text : item.lesson.note) ?? '')}</div>
      </div>
    </button>
  )
}

/** Notes section on a student's page: free notes + lesson notes, newest first. */
export function StudentNotes({ student, onOpenLesson }: { student: Student; onOpenLesson: (o: Occurrence) => void }) {
  const feed = useFeed(student.id)
  const [all, setAll] = useState(false)
  const [editing, setEditing] = useState<Note | null>(null)
  const row = (it: (typeof feed)[number]) => (
    <FeedRow key={it.id} item={it} onOpenNote={setEditing} onOpenLesson={onOpenLesson} />
  )
  return (
    <Section title={t.notes.title}>
      <Composer key={student.id} studentId={student.id} placeholder={t.notes.newAboutStudent} />
      {feed.length > 0 && (
        <Card className="p-0">
          <RowList items={feed.slice(0, 5)} className="divide-y divide-slate-100 dark:divide-slate-800">{row}</RowList>
          <Fold open={all && feed.length > 5} className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
            {feed.slice(5).map(row)}
          </Fold>
        </Card>
      )}
      {feed.length > 5 && <ShowMore open={all} onToggle={setAll} more={t.common.showAll(feed.length)} less={t.common.showLess} />}
      {editing && <NoteSheet note={editing} onClose={() => setEditing(null)} />}
    </Section>
  )
}

/** All notes across students, with search and a filter. */
export function NotesView({ onBack }: { onBack: () => void }) {
  const { data } = useData()
  const [filter, setFilter] = useState<string | undefined | null>(undefined) // undefined = all, null = general
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<Note | null>(null)
  const [lesson, setLesson] = useState<Occurrence | null>(null)
  const feed = useFeed(filter)
  const allFeed = useFeed(undefined)
  const query = q.trim().toLowerCase()
  const items = query
    ? feed.filter((it) => (it.kind === 'note' ? it.note.text : it.lesson.note ?? '').toLowerCase().includes(query))
    : feed

  const withNotes = new Set(allFeed.map((it) => (it.kind === 'note' ? it.note.studentId : it.lesson.studentId)).filter(Boolean) as string[])
  const students = data.students.filter((s) => withNotes.has(s.id)).sort((a, b) => a.name.localeCompare(b.name, t.locale))

  return (
    <div className="space-y-5">
      <div className="animate-fade-up">
        <button className="-ml-1 flex items-center gap-0.5 py-2 text-[15px] font-medium text-indigo-600 dark:text-indigo-400" onClick={onBack}>
          <IconChevronLeft className="h-5 w-5" /> {t.notes.back}
        </button>
        <h1 className="text-[28px] leading-tight font-bold tracking-tight">{t.notes.title}</h1>
        <p className="text-sm text-muted">{t.notes.subtitle}</p>
      </div>

      <Composer key={typeof filter === 'string' ? filter : ''} studentId={typeof filter === 'string' ? filter : undefined} placeholder={typeof filter === 'string' ? t.notes.aboutStudent : t.notes.generalPlaceholder} />

      <div className="relative">
        <IconSearch className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-muted" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.notes.search} className="pl-11" />
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {[
          { key: 'all', label: t.notes.all, value: undefined as string | undefined | null },
          { key: 'general', label: t.notes.generalMany, value: null },
          ...students.map((s) => ({ key: s.id, label: s.name, value: s.id })),
        ].map((c) => (
          <button
            key={c.key}
            aria-pressed={filter === c.value}
            onClick={() => setFilter(c.value)}
            className={cx(
              'min-h-9 shrink-0 rounded-full px-3.5 text-sm font-semibold whitespace-nowrap transition active:scale-95',
              filter === c.value ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30' : 'bg-white text-slate-600 ring-1 ring-slate-900/5 dark:bg-slate-800 dark:text-slate-300',
            )}
          >
            {c.label}
          </button>
        ))}
      </div>

      {items.length === 0 ? (
        <Empty scene={query ? <MagnifierScene /> : <PencilScene />} title={query ? t.notes.notFound : t.notes.empty}>
          {!query && t.notes.emptyText}
        </Empty>
      ) : (
        <Card className="p-0">
          <RowList key={`${filter} ${query}`} items={items} className="divide-y divide-slate-100 dark:divide-slate-800">
            {(it) => <FeedRow item={it} showStudent={filter === undefined} onOpenNote={setEditing} onOpenLesson={setLesson} />}
          </RowList>
        </Card>
      )}

      {editing && <NoteSheet note={editing} onClose={() => setEditing(null)} />}
      {lesson && <LessonSheet occurrence={lesson} onClose={() => setLesson(null)} />}
    </div>
  )
}

function NoteSheet({ note, onClose }: { note: Note; onClose: () => void }) {
  const { data, store } = useData()
  const [text, setText] = useState(note.text)
  const student = data.students.find((s) => s.id === note.studentId)
  return (
    <Sheet title={t.notes.one} subtitle={`${student?.name ?? t.notes.general}\u00a0· ${whenText(note.date)}`} onClose={onClose}>
      {(close) => (
        <div className="space-y-4">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={5}
            className="block w-full resize-none rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-base outline-none focus:border-indigo-400 focus:bg-white dark:border-slate-700 dark:bg-slate-800"
          />
          <SheetAction>
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={!text.trim() || text === note.text}
              onClick={() => {
                void store.put('notes', { ...note, text: text.trim() })
                toast(t.common.saved)
                close()
              }}
            >
              {t.common.save}
            </Button>
          </SheetAction>
          <Button
            variant="danger"
            size="sm"
            className="w-full"
            onClick={async () => {
              const ok = await confirmAction({ title: t.notes.deleteTitle, confirmLabel: t.common.delete, danger: true })
              if (!ok) return
              void store.remove('notes', note.id)
              toast(t.notes.deleted)
              close()
            }}
          >
            <IconTrash className="h-4 w-4" /> {t.common.delete}
          </Button>
        </div>
      )}
    </Sheet>
  )
}
