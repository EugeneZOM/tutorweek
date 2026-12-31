import type { AppData, DateStr, Goal, GoalState, Topic } from './types'

/** Goals and topics are ordered by a number of their own: a merged list keeps no order. */
const inOrder = <T extends { id: string; order: number }>(list: readonly T[]): T[] =>
  [...list].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1))

const orderAfter = (list: readonly { order: number }[]) => list.reduce((max, x) => Math.max(max, x.order), 0) + 1

export const topicsOf = (goal: Goal): Topic[] => inOrder(goal.topics)
export const openTopics = (goal: Goal): Topic[] => topicsOf(goal).filter((x) => !x.doneAt)

/** A student's goals: being worked on, planned in their order, and reached, the latest first. */
export function goalsOf(data: AppData, studentId: string): Record<GoalState, Goal[]> {
  const own = inOrder(data.goals.filter((g) => g.studentId === studentId))
  return {
    now: own.filter((g) => g.state === 'now'),
    next: own.filter((g) => g.state === 'next'),
    done: own.filter((g) => g.state === 'done').sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? '')),
  }
}

/** Goals to keep in mind at a lesson: those of its subject, and those of no subject in particular. */
export function goalsForLesson(data: AppData, studentId: string, subjectId?: string): Goal[] {
  return goalsOf(data, studentId).now.filter((g) => !g.subjectId || !subjectId || g.subjectId === subjectId)
}

/** The planned goal to offer once this one is reached: first of the same subject, else first of all. */
export function goalAfter(data: AppData, goal: Goal): Goal | undefined {
  const { next } = goalsOf(data, goal.studentId)
  return next.find((g) => g.subjectId === goal.subjectId) ?? next[0]
}

export const nextOrder = (data: AppData, studentId: string) => orderAfter(data.goals.filter((g) => g.studentId === studentId))

/** Topics typed or pasted one per line, with or without bullets. */
export function parseTopics(text: string): string[] {
  const titles = text.split('\n').map((line) => line.replace(/^\s*(?:[-–—•*]|\d+[.)])\s+/, '').trim())
  return [...new Set(titles.filter(Boolean))]
}

export function addTopics(goal: Goal, titles: string[], id: () => string): Goal {
  const order = orderAfter(goal.topics)
  return { ...goal, topics: [...goal.topics, ...titles.map((title, i) => ({ id: id(), title, order: order + i }))] }
}

export function editTopic(goal: Goal, id: string, patch: Partial<Topic>): Goal {
  return { ...goal, topics: goal.topics.map((x) => (x.id === id ? { ...x, ...patch } : x)) }
}

/** Learnt on `date`, or not learnt after all. */
export function toggleTopic(goal: Goal, id: string, date: DateStr): Goal {
  return { ...goal, topics: goal.topics.map((x) => (x.id === id ? { ...x, doneAt: x.doneAt ? undefined : date } : x)) }
}

export function removeTopic(goal: Goal, id: string): Goal {
  return { ...goal, topics: goal.topics.filter((x) => x.id !== id) }
}

/** Swaps an item with its neighbour; returns only the items whose number changes. */
export function moveItem<T extends { id: string; order: number }>(list: readonly T[], id: string, by: -1 | 1): T[] {
  const sorted = inOrder(list)
  const from = sorted.findIndex((x) => x.id === id)
  const to = from + by
  if (from < 0 || to < 0 || to >= sorted.length) return []
  const orders = sorted.map((x) => x.order)
  // equal numbers come from two devices adding at once
  for (let i = 1; i < orders.length; i++) orders[i] = Math.max(orders[i], orders[i - 1] + 1)
  ;[sorted[from], sorted[to]] = [sorted[to], sorted[from]]
  return sorted.flatMap((x, i) => (x.order === orders[i] ? [] : [{ ...x, order: orders[i] }]))
}

/** Moves a topic among those not learnt yet: the learnt ones are shown apart. */
export function moveTopic(goal: Goal, id: string, by: -1 | 1): Goal {
  const moved = new Map(moveItem(openTopics(goal), id, by).map((x) => [x.id, x]))
  return { ...goal, topics: goal.topics.map((x) => moved.get(x.id) ?? x) }
}

/** The goal started, put off, reached or taken up again on `date`. */
export function withState(goal: Goal, state: GoalState, date: DateStr): Goal {
  const { startedAt, doneAt, ...rest } = goal
  if (state === 'next') return { ...rest, state }
  if (state === 'now') return { ...rest, state, startedAt: startedAt ?? date }
  return { ...rest, state, startedAt, doneAt: doneAt ?? date }
}

/** Moves the topics not yet learnt from one goal to the end of another. */
export function carryTopics(from: Goal, to: Goal): { from: Goal; to: Goal } {
  const order = orderAfter(to.topics)
  const carried = openTopics(from).map((x, i) => ({ ...x, order: order + i }))
  return { from: { ...from, topics: from.topics.filter((x) => x.doneAt) }, to: { ...to, topics: [...to.topics, ...carried] } }
}
