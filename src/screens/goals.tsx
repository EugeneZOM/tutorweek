import { tidy } from '../i18n/tidy'
import { useRef, useState } from 'react'
import { newId } from '../data/store'
import { useData } from '../data/useData'
import { EARLIEST_START, datePart, formatDayShortDated, today } from '../domain/dates'
import { addTopics, carryTopics, editTopic, goalAfter, goalsForLesson, goalsOf, moveItem, moveTopic, nextOrder, openTopics, parseTopics, removeTopic, toggleTopic, topicsOf, withState } from '../domain/goals'
import type { Occurrence } from '../domain/occurrences'
import type { DateStr, Goal, Topic } from '../domain/types'
import { t } from '../i18n'
import { confirmAction, cx, toast } from '../ui/format'
import { IconCheck, IconChevronRight, IconPlus, IconTarget, IconTrash, IconX } from '../ui/icons'
import { Button, Card, Empty, Field, Fold, Hint, Input, Section, Segmented, Sheet, SheetAction, ShowMore } from '../ui/kit'
import { celebrate, useReorder } from '../ui/motion'
import { FlagScene } from '../ui/scenes'
import { SubjectBadge, SubjectPicker } from './subjects'
import { TopicAdder } from './TopicAdder'
import { useGoalEdit } from './useGoalEdit'

const LIST = 'divide-y divide-slate-200/70 rounded-2xl bg-slate-50 dark:divide-slate-700 dark:bg-slate-800'

const validDone = (date: DateStr) => !!date && date >= EARLIEST_START && date <= today()

type Open =
  | { kind: 'goal'; goal?: Goal; /** the goal just reached, whose open topics move to the new one */ from?: Goal }
  | { kind: 'topic'; goal: Goal; topic: Topic; onRemove: (topic: Topic) => void }
  | { kind: 'finish'; goal: Goal }

/** Goals on a student's page: what is worked on now, what comes next and what has been reached. */
export function StudentGoals({ studentId }: { studentId: string }) {
  const { data } = useData()
  const { edit, latest } = useGoalEdit()
  const { now, next, done } = goalsOf(data, studentId)
  const queue = useReorder(next.map((g) => g.id))
  const [open, setOpen] = useState<Open | null>(null)
  const [showDone, setShowDone] = useState(false)
  const close = () => setOpen(null)

  return (
    <Section
      title={t.goals.section}
      action={
        <Button variant="ghost" size="sm" onClick={() => setOpen({ kind: 'goal' })}>
          <IconPlus className="h-4 w-4" /> {t.goals.add}
        </Button>
      }
    >
      {now.length === 0 && <Empty icon={<IconTarget className="h-6 w-6" />}>{next.length + done.length > 0 ? t.goals.noneNow : t.goals.empty}</Empty>}
      {now.map((goal) => (
        <GoalCard key={goal.id} goal={goal} onOpen={setOpen} />
      ))}

      {next.length > 0 && (
        <>
          <h3 className="px-1 pt-1 text-[13px] font-semibold text-muted">{t.goals.next}</h3>
          <Card className="p-0">
            <div ref={queue} className="divide-y divide-slate-100 dark:divide-slate-800">
              {next.map((goal, i) => (
                <div key={goal.id} className="flex items-center gap-1 pr-2">
                  <button onClick={() => setOpen({ kind: 'goal', goal })} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left transition active:bg-slate-50 dark:active:bg-slate-800">
                    <span className="w-4 shrink-0 text-center text-sm font-semibold text-muted">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold wrap-anywhere">{tidy(goal.title)}</span>
                      <GoalMeta goal={goal} />
                    </span>
                  </button>
                  {next.length > 1 && (
                    <MoveButtons
                      title={goal.title}
                      first={i === 0}
                      last={i === next.length - 1}
                      onMove={(by) => {
                        for (const { id, order } of moveItem(next.map(latest), goal.id, by)) edit(id, (g) => ({ ...g, order }))
                      }}
                    />
                  )}
                </div>
              ))}
            </div>
          </Card>
        </>
      )}

      {done.length > 0 && (
        <Fold open={showDone} className="space-y-2.5">
          <h3 className="px-1 pt-1 text-[13px] font-semibold text-muted">{t.goals.doneTitle}</h3>
          <Card className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
            {done.map((goal) => (
              <button key={goal.id} onClick={() => setOpen({ kind: 'goal', goal })} className="flex w-full items-center gap-3 px-4 py-3 text-left transition active:bg-slate-50 dark:active:bg-slate-800">
                <Tick on />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold wrap-anywhere">{tidy(goal.title)}</span>
                  <GoalMeta goal={goal} />
                </span>
                <IconChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
              </button>
            ))}
          </Card>
        </Fold>
      )}
      {done.length > 0 && <ShowMore open={showDone} onToggle={setShowDone} more={t.goals.showDone(done.length)} less={t.goals.hideDone} />}

      {open?.kind === 'goal' && <GoalSheet studentId={studentId} goal={open.goal} from={open.from} onClose={close} />}
      {open?.kind === 'topic' && <TopicSheet goal={open.goal} topic={open.topic} onRemove={open.onRemove} onClose={close} />}
      {open?.kind === 'finish' && <FinishSheet goal={open.goal} onClose={(from) => setOpen(from ? { kind: 'goal', from } : null)} />}
    </Section>
  )
}

function Tick({ on }: { on: boolean }) {
  // only what is ticked in sight bounces, not what was ticked before
  const [before] = useState(on)
  return (
    <span
      className={cx(
        'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-200',
        on ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-slate-300 dark:border-slate-600',
        on && !before && 'animate-tick',
      )}
    >
      {/* the length of the mark is 20: moved by as much, it is drawn from its start */}
      <IconCheck
        className={cx('h-4 w-4 shrink-0 [stroke-dasharray:20] transition-[stroke-dashoffset,opacity] duration-300', on ? '[stroke-dashoffset:0]' : 'opacity-0 [stroke-dashoffset:20]')}
        strokeWidth={2.6}
      />
    </span>
  )
}

function TopicDetails({ topic }: { topic: Topic }) {
  const text = [topic.doneAt && formatDayShortDated(topic.doneAt), topic.note].filter(Boolean).join('\u00a0· ')
  return text ? <span className="text-xs text-muted wrap-anywhere">{tidy(text)}</span> : null
}

function GoalMeta({ goal }: { goal: Goal }) {
  const done = goal.topics.length - openTopics(goal).length
  const text = [
    goal.topics.length > 0 && t.goals.progress(done, goal.topics.length),
    goal.state === 'now' && goal.startedAt && t.goals.since(formatDayShortDated(goal.startedAt)),
    goal.state === 'done' && goal.doneAt && formatDayShortDated(goal.doneAt),
  ].filter(Boolean)
  if (text.length === 0 && !goal.subjectId) return null
  return (
    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
      <SubjectBadge subjectId={goal.subjectId} />
      {text.join('\u00a0· ')}
    </span>
  )
}

function MoveButtons({ title, first, last, onMove }: { title: string; first: boolean; last: boolean; onMove: (by: -1 | 1) => void }) {
  const cls = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition active:scale-90 disabled:opacity-30'
  return (
    <span className="flex shrink-0">
      <button type="button" className={cls} disabled={first} onClick={() => onMove(-1)} aria-label={t.goals.up(title)}>
        <IconChevronRight className="h-4 w-4 -rotate-90" />
      </button>
      <button type="button" className={cls} disabled={last} onClick={() => onMove(1)} aria-label={t.goals.down(title)}>
        <IconChevronRight className="h-4 w-4 rotate-90" />
      </button>
    </span>
  )
}

function GoalCard({ goal, onOpen }: { goal: Goal; onOpen: (open: Open) => void }) {
  const { edit } = useGoalEdit()
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')
  const [showLearnt, setShowLearnt] = useState(false)
  /** ticked or unticked on this visit: they stay in place, so that a slip can be undone */
  const [ticked, setTicked] = useState<string[]>([])
  /** topics deleted from this card: they can be brought back until the page is left */
  const [deleted, setDeleted] = useState<Topic[]>([])
  const topics = topicsOf(goal)
  const left = openTopics(goal).length
  const learnt = topics.filter((x) => x.doneAt && !ticked.includes(x.id))
  /** the last topic has just been ticked, not on an earlier visit */
  const justDone = topics.length > 0 && left === 0 && ticked.length > 0
  const removed = deleted.filter((x) => !topics.some((y) => y.id === x.id))

  const add = (titles: string[]) => {
    if (titles.length > 0) edit(goal.id, (g) => addTopics(g, titles, newId))
  }

  const row = (topic: Topic) => (
    <div key={topic.id} className="flex items-stretch">
      <button
        role="checkbox"
        aria-checked={!!topic.doneAt}
        aria-label={topic.title}
        className="flex shrink-0 items-center py-2 pr-3 pl-4 transition active:scale-90"
        onClick={() => {
          setTicked((ids) => [...ids, topic.id])
          edit(goal.id, (g) => toggleTopic(g, topic.id, today()))
        }}
      >
        <Tick on={!!topic.doneAt} />
      </button>
      <button
        className="flex min-h-11 min-w-0 flex-1 flex-col justify-center py-2 pr-4 text-left"
        onClick={() => onOpen({ kind: 'topic', goal, topic, onRemove: (x) => setDeleted((list) => [...list.filter((y) => y.id !== x.id), x]) })}
      >
        <span className={cx('text-[15px] leading-snug wrap-anywhere', topic.doneAt && 'text-muted')}>{tidy(topic.title)}</span>
        <TopicDetails topic={topic} />
      </button>
    </div>
  )

  return (
    <Card className="p-0">
      <button onClick={() => onOpen({ kind: 'goal', goal })} className="flex w-full items-center gap-3 px-4 pt-3.5 pb-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] leading-snug font-bold wrap-anywhere">{tidy(goal.title)}</span>
          <GoalMeta goal={goal} />
        </span>
        <IconChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
      </button>
      {topics.length > 0 && (
        <div className="mx-4 mb-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800">
          <div className={cx('h-full rounded-full bg-emerald-600 transition-all duration-700', justDone && 'animate-shine')} style={{ width: `${((topics.length - left) / topics.length) * 100}%` }} />
        </div>
      )}
      {topics.filter((x) => !x.doneAt || ticked.includes(x.id)).map(row)}
      {learnt.length > 0 && <Fold open={showLearnt}>{learnt.map(row)}</Fold>}
      {learnt.length > 0 && <ShowMore open={showLearnt} onToggle={setShowLearnt} more={t.goals.showLearnt(learnt.length)} less={t.goals.hideLearnt} />}
      {topics.length > 0 && (
        <Fold open={left === 0}>
          <p className="px-4 pt-1.5 pb-1 text-sm text-muted">{t.goals.allLearnt}</p>
        </Fold>
      )}
      {removed.map((x) => (
        <div key={x.id} className="flex animate-fade-in items-center justify-between gap-2 px-4 py-1 text-sm text-muted" role="status">
          <span className="min-w-0 wrap-anywhere">{t.goals.topicDeleted(x.title)}</span>
          <Button variant="ghost" size="sm" onClick={() => edit(goal.id, (g) => ({ ...g, topics: [...removeTopic(g, x.id).topics, x] }))}>
            {t.goals.bringBack}
          </Button>
        </div>
      ))}
      <div className="space-y-2 px-4 pt-1 pb-3">
        {adding && (
          <div
            className="animate-fade-in"
            // left empty, the field folds back into the button; a topic typed but not added stays
            onBlur={(e) => {
              if (!text.trim() && !e.currentTarget.contains(e.relatedTarget)) setAdding(false)
            }}
          >
            <TopicAdder autoFocus text={text} onText={setText} onAdd={add} />
          </div>
        )}
        <div className="flex flex-wrap justify-between gap-2">
          {!adding && (
            <Button variant="ghost" size="sm" className="-ml-3" onClick={() => setAdding(true)}>
              <IconPlus className="h-4 w-4" /> {t.goals.addTopic}
            </Button>
          )}
          <Button
            variant={topics.length > 0 && left === 0 ? 'primary' : 'secondary'}
            size="sm"
            className={cx('ml-auto', justDone && 'animate-nudge')}
            onClick={() => {
              add(parseTopics(text))
              setText('')
              setAdding(false)
              onOpen({ kind: 'finish', goal })
            }}
          >
            {t.goals.reached}
          </Button>
        </div>
      </div>
    </Card>
  )
}

function GoalSheet({ studentId, goal: opened, from, onClose }: { studentId: string; goal?: Goal; from?: Goal; onClose: () => void }) {
  const { data, store } = useData()
  const { edit, latest } = useGoalEdit()
  // while a removed goal's sheet slides away, it is no longer in the data
  const goal = opened && (data.goals.find((g) => g.id === opened.id) ?? opened)
  const source = from && (data.goals.find((g) => g.id === from.id) ?? from)
  const [title, setTitle] = useState(goal?.title ?? '')
  const [subjectId, setSubjectId] = useState(goal ? goal.subjectId : from?.subjectId)
  const [state, setState] = useState<'now' | 'next'>(from || goalsOf(data, studentId).now.length === 0 ? 'now' : 'next')
  const [topicText, setTopicText] = useState('')
  const [doneAt, setDoneAt] = useState(goal?.doneAt ?? '')
  const topics = goal ? topicsOf(goal) : []
  const open = goal ? openTopics(goal) : []
  /** all of them, what is still to learn first */
  const listed = [...open, ...topics.filter((x) => x.doneAt)]
  /** topics of a goal not created yet */
  const [drafts, setDrafts] = useState<{ id: string; title: string }[]>([])
  const [editing, setEditing] = useState<Topic | null>(null)
  const topicRows = useReorder(listed.map((x) => x.id))
  const valid = !!title.trim() && (goal?.state !== 'done' || validDone(doneAt))
  /** with what the fields say, the topic typed but not added included */
  const filled = (g: Goal): Goal => addTopics({ ...g, title: title.trim(), subjectId, ...(g.state === 'done' && { doneAt }) }, parseTopics(topicText), newId)

  const create = () => {
    const blank: Goal = { id: newId(), studentId, title: title.trim(), subjectId, state: 'next', order: nextOrder(data, studentId), topics: [] }
    const added = withState(addTopics(blank, [...drafts.map((x) => x.title), ...parseTopics(topicText)], newId), state, today())
    if (!source || openTopics(source).length === 0) return void store.put('goals', added)
    void store.put('goals', carryTopics(latest(source), added).to)
    edit(source.id, (g) => carryTopics(g, added).from)
  }

  return (
    <Sheet title={goal ? t.goals.one : t.goals.newTitle} subtitle={data.students.find((s) => s.id === studentId)?.name} onClose={onClose} unsaved={drafts.length > 0}>
      {(close) => (
        <div className="space-y-5">
          <Field label={t.goals.title}>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t.goals.titlePlaceholder} />
          </Field>
          {!goal && (
            <Field label={t.goals.when}>
              <Segmented
                value={state}
                onChange={setState}
                options={[
                  { value: 'now', label: t.goals.now },
                  { value: 'next', label: t.goals.later },
                ]}
              />
            </Field>
          )}
          {!goal && (
            <Field label={t.goals.topics} hint={t.goals.topicsHint}>
              <div className="space-y-2">
                {drafts.length > 0 && (
                  <div className={LIST}>
                    {drafts.map((x) => (
                      <div key={x.id} className="flex min-h-12 animate-fade-in items-center gap-1 pr-1 pl-3.5">
                        <span className="min-w-0 flex-1 py-1.5 text-[15px] leading-snug wrap-anywhere">{tidy(x.title)}</span>
                        <button type="button" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition active:scale-90" aria-label={t.goals.removeDraft(x.title)} onClick={() => setDrafts((list) => list.filter((y) => y.id !== x.id))}>
                          <IconX className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <TopicAdder text={topicText} onText={setTopicText} onAdd={(titles) => setDrafts((list) => [...list, ...titles.map((x) => ({ id: newId(), title: x }))])} />
              </div>
            </Field>
          )}
          {source && openTopics(source).length > 0 && (
            <Hint>
              {t.goals.carried(
                openTopics(source)
                  .map((x) => x.title)
                  .join(', '),
              )}
            </Hint>
          )}
          {goal?.state === 'done' && (
            <Field label={t.goals.reachedOn}>
              <Input type="date" min={EARLIEST_START} max={today()} value={doneAt} onChange={(e) => setDoneAt(e.target.value)} />
            </Field>
          )}
          <Field label={t.goals.subject}>
            <SubjectPicker value={subjectId} onChange={setSubjectId} />
          </Field>
          {goal && (listed.length > 0 || goal.state !== 'done') && (
            <Field label={topics.length > 0 ? `${t.goals.topics}\u00a0· ${t.goals.learntCount(topics.length - open.length, topics.length)}` : t.goals.topics}>
              <div className="space-y-2">
                {listed.length > 0 && (
                  <div ref={topicRows} className={LIST}>
                    {listed.map((topic, i) => (
                      <div key={topic.id} className="flex min-h-12 items-stretch pr-1">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={!!topic.doneAt}
                          aria-label={topic.title}
                          className="flex shrink-0 items-center pr-3 pl-3.5 transition active:scale-90"
                          onClick={() => edit(goal.id, (g) => toggleTopic(g, topic.id, today()))}
                        >
                          <Tick on={!!topic.doneAt} />
                        </button>
                        <button type="button" className="flex min-w-0 flex-1 items-center gap-1 py-1.5 text-left" aria-label={t.goals.editTopic(topic.title)} onClick={() => setEditing(topic)}>
                          <span className="min-w-0 flex-1">
                            <span className={cx('block text-[15px] leading-snug wrap-anywhere', topic.doneAt && 'text-muted')}>{tidy(topic.title)}</span>
                            <TopicDetails topic={topic} />
                          </span>
                          {(topic.doneAt || open.length < 2) && <IconChevronRight className="mr-2.5 h-4 w-4 shrink-0 text-slate-400" />}
                        </button>
                        {!topic.doneAt && open.length > 1 && (
                          <span className="flex items-center">
                            <MoveButtons title={topic.title} first={i === 0} last={i === open.length - 1} onMove={(by) => edit(goal.id, (g) => moveTopic(g, topic.id, by))} />
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {goal.state !== 'done' && <TopicAdder text={topicText} onText={setTopicText} onAdd={(titles) => edit(goal.id, (g) => addTopics(g, titles, newId))} />}
              </div>
            </Field>
          )}
          <SheetAction>
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={!valid}
              onClick={() => {
                if (!goal) {
                  create()
                  toast(t.goals.added)
                } else if (edit(goal.id, filled)) toast(t.common.saved)
                close()
              }}
            >
              {goal ? t.common.save : t.goals.add}
            </Button>
          </SheetAction>
          {goal && (
            <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <Button
                className="w-full"
                disabled={!title.trim()}
                onClick={() => {
                  if (edit(goal.id, (g) => withState(filled(g), g.state === 'now' ? 'next' : 'now', today()))) toast(goal.state === 'now' ? t.common.saved : t.goals.started)
                  close()
                }}
              >
                {{ now: t.goals.putOff, next: t.goals.startNow, done: t.goals.reopen }[goal.state]}
              </Button>
              <Button
                variant="danger"
                size="sm"
                className="w-full"
                onClick={async () => {
                  const message = topics.length > 0 ? t.goals.deleteText(topics.length) : undefined
                  if (!(await confirmAction({ title: t.goals.deleteTitle, message, confirmLabel: t.common.delete, danger: true }))) return
                  void store.remove('goals', goal.id)
                  toast(t.goals.deleted)
                  close()
                }}
              >
                <IconTrash className="h-4 w-4" /> {t.goals.delete}
              </Button>
            </div>
          )}
          {goal && editing && <TopicSheet goal={goal} topic={editing} onClose={() => setEditing(null)} />}
        </div>
      )}
    </Sheet>
  )
}

/** `onRemove` takes the deleted topic to offer it back; without it, deleting asks first. */
function TopicSheet({ goal, topic, onRemove, onClose }: { goal: Goal; topic: Topic; onRemove?: (topic: Topic) => void; onClose: () => void }) {
  const { edit, latest } = useGoalEdit()
  const [title, setTitle] = useState(topic.title)
  const [note, setNote] = useState(topic.note ?? '')
  const [doneAt, setDoneAt] = useState(topic.doneAt ?? '')
  return (
    <Sheet title={t.goals.topic} subtitle={tidy(goal.title)} onClose={onClose}>
      {(close) => (
        <div className="space-y-5">
          <Field label={t.goals.topicName}>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label={t.goals.topicNote}>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t.goals.topicNotePlaceholder} />
          </Field>
          {topic.doneAt && (
            <Field label={t.goals.learntOn}>
              <Input type="date" min={EARLIEST_START} max={today()} value={doneAt} onChange={(e) => setDoneAt(e.target.value)} />
            </Field>
          )}
          <SheetAction>
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={!title.trim() || (!!topic.doneAt && !validDone(doneAt))}
              onClick={() => {
                if (edit(goal.id, (g) => editTopic(g, topic.id, { title: title.trim(), note: note.trim() || undefined, ...(topic.doneAt && { doneAt }) }))) toast(t.common.saved)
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
              if (!onRemove && !(await confirmAction({ title: t.goals.deleteTopicTitle(topic.title), confirmLabel: t.common.delete, danger: true }))) return
              onRemove?.(latest(goal).topics.find((x) => x.id === topic.id) ?? topic)
              edit(goal.id, (g) => removeTopic(g, topic.id))
              close()
            }}
          >
            <IconTrash className="h-4 w-4" /> {t.goals.deleteTopic}
          </Button>
        </div>
      )}
    </Sheet>
  )
}

/** The goal is reached: what comes next? `onClose` gets the goal if a new one is to be set after it. */
function FinishSheet({ goal, onClose }: { goal: Goal; onClose: (from?: Goal) => void }) {
  const { data } = useData()
  const { edit, latest } = useGoalEdit()
  // fixed when opened: once started, the next goal is no longer among the planned ones
  const [planned] = useState(() => goalAfter(data, goal))
  // unless another device has deleted it since: its topics would go nowhere
  const next = planned && data.goals.some((g) => g.id === planned.id) ? planned : undefined
  const [left] = useState(() => openTopics(latest(goal)))
  const [carry, setCarry] = useState(true)
  const setNew = useRef(false)

  const finish = (close: () => void) => {
    if (edit(goal.id, (g) => withState(g, 'done', today()))) {
      toast(t.goals.reachedToast)
      celebrate()
    }
    close()
  }

  return (
    <Sheet title={t.goals.reached} subtitle={tidy(goal.title)} onClose={() => onClose(setNew.current ? goal : undefined)}>
      {(close) => (
        <div className="space-y-3">
          <div className="mx-auto -mt-2 w-52">
            <FlagScene />
          </div>
          {left.length > 0 && (
            <div className="space-y-3 pb-2">
              <Hint>
                {t.goals.openLeft(left.map((x) => x.title).join(', '))}
              </Hint>
              {next && (
                <button type="button" role="checkbox" aria-checked={carry} onClick={() => setCarry(!carry)} className="flex min-h-11 w-full items-center gap-3 text-left text-[15px] font-medium">
                  <Tick on={carry} /> {t.goals.carry}
                </button>
              )}
            </div>
          )}
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            onClick={() => {
              if (next) {
                const started = edit(next.id, (n) => {
                  const now = withState(n, 'now', today())
                  return carry ? carryTopics(latest(goal), now).to : now
                })
                if (carry && started) edit(goal.id, (g) => carryTopics(g, next).from)
              } else setNew.current = true
              finish(close)
            }}
          >
            <span className="min-w-0 py-2 wrap-anywhere">{next ? t.goals.finishAndStart(next.title) : t.goals.finishAndNew}</span>
          </Button>
          <Button className="w-full" onClick={() => finish(close)}>
            {t.goals.finishOnly}
          </Button>
        </div>
      )}
    </Sheet>
  )
}

/** In a lesson: what is being worked on, to plan by and to tick off. */
export function LessonGoals({ occurrence: o }: { occurrence: Occurrence }) {
  const { data } = useData()
  const { edit } = useGoalEdit()
  /** goals whose topics are all shown */
  const [unfolded, setUnfolded] = useState<string[]>([])
  /** ticked here: they stay in sight, so that a slip can be undone */
  const [ticked, setTicked] = useState<string[]>([])
  const goals = goalsForLesson(data, o.studentId, o.subjectId)
  if (goals.length === 0) return null
  const day = datePart(o.start)
  const learntOn = day < today() ? day : today()

  return (
    <section className="space-y-2.5">
      <div>
        <h3 className="text-[15px] font-bold">{t.goals.atLesson}</h3>
        {goals.some((g) => openTopics(g).length > 0) && <p className="text-xs text-muted">{t.goals.tickHint}</p>}
      </div>
      {goals.map((goal) => {
        const topics = topicsOf(goal).filter((x) => !x.doneAt || ticked.includes(x.id))
        const showAll = unfolded.includes(goal.id)
        const row = (topic: Topic) => (
          <button
            key={topic.id}
            type="button"
            role="checkbox"
            aria-checked={!!topic.doneAt}
            className="flex min-h-11 w-full items-center gap-3 py-1 text-left"
            onClick={() => {
              setTicked((ids) => [...ids, topic.id])
              edit(goal.id, (g) => toggleTopic(g, topic.id, learntOn))
            }}
          >
            <Tick on={!!topic.doneAt} />
            <span className="min-w-0">
              <span className={cx('block text-[15px] leading-snug wrap-anywhere', topic.doneAt && 'text-muted')}>{tidy(topic.title)}</span>
              {topic.note && <span className="block text-xs text-muted wrap-anywhere">{tidy(topic.note)}</span>}
            </span>
          </button>
        )
        return (
          <div key={goal.id} className="rounded-2xl bg-slate-50 px-3.5 py-2.5 dark:bg-slate-800/60">
            <div className="flex items-start gap-2 text-sm font-semibold">
              <IconTarget className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <span className="min-w-0 wrap-anywhere">{tidy(goal.title)}</span>
            </div>
            {topics.slice(0, TOPICS_AT_ONCE).map(row)}
            <Fold open={showAll && topics.length > TOPICS_AT_ONCE}>{topics.slice(TOPICS_AT_ONCE).map(row)}</Fold>
            {topics.length > TOPICS_AT_ONCE && <ShowMore open={showAll} onToggle={(open) => setUnfolded((ids) => (open ? [...ids, goal.id] : ids.filter((x) => x !== goal.id)))} more={t.common.showAll(topics.length)} less={t.common.showLess} />}
          </div>
        )
      })}
    </section>
  )
}

const TOPICS_AT_ONCE = 5
