import { describe, expect, it } from 'vitest'
import { emptyData } from '../data/store'
import { addTopics, carryTopics, goalAfter, goalsForLesson, goalsOf, moveItem, moveTopic, openTopics, parseTopics, topicsOf, withState } from './goals'
import { merge, stamp, type Version } from './merge'
import type { Goal } from './types'
import { isValidRecord } from './validate'

const goal = (id: string, extra: Partial<Goal> = {}): Goal => ({ id, studentId: 's', title: id, state: 'next', order: 1, topics: [], ...extra })
const topics = (...titles: string[]) => titles.map((title, i) => ({ id: title, title, order: i + 1 }))
const titles = (g: Goal) => topicsOf(g).map((x) => x.title)

describe('goals of a student', () => {
  const data = {
    ...emptyData(),
    goals: [
      goal('ten', { order: 3, subjectId: 'math' }),
      goal('nine', { order: 2, subjectId: 'eng' }),
      goal('any', { state: 'now' }),
      goal('math', { state: 'now', subjectId: 'math', order: 4 }),
      goal('old', { state: 'done', doneAt: '2026-01-01' }),
      goal('recent', { state: 'done', doneAt: '2026-02-01' }),
      goal('other', { studentId: 'x', state: 'now' }),
    ],
  }

  it('are grouped by state, the planned in their order and the reached from the latest', () => {
    const { now, next, done } = goalsOf(data, 's')
    expect([now, next, done].map((l) => l.map((g) => g.id))).toEqual([['any', 'math'], ['nine', 'ten'], ['recent', 'old']])
  })

  it('show at a lesson of their subject or of any', () => {
    expect(goalsForLesson(data, 's', 'eng').map((g) => g.id)).toEqual(['any'])
    expect(goalsForLesson(data, 's', 'math').map((g) => g.id)).toEqual(['any', 'math'])
    expect(goalsForLesson(data, 's').map((g) => g.id)).toEqual(['any', 'math'])
  })

  it('are followed by a planned one of the same subject, else by the first', () => {
    expect(goalAfter(data, data.goals[3])?.id).toBe('ten')
    expect(goalAfter(data, data.goals[2])?.id).toBe('nine')
    expect(goalAfter(data, data.goals[6])).toBeUndefined()
  })

  it('keep the start when reached, and lose the dates when put off', () => {
    const started = withState(goal('g'), 'now', '2026-01-01')
    const done = withState(started, 'done', '2026-02-01')
    expect(done).toMatchObject({ state: 'done', startedAt: '2026-01-01', doneAt: '2026-02-01' })
    expect(withState(done, 'now', '2026-03-01')).toEqual(started)
    expect(withState(started, 'next', '2026-03-01')).toEqual(goal('g'))
  })
})

describe('topics', () => {
  it('are read one per line, without bullets and repeats', () => {
    expect(parseTopics('- Дроби\n\n2. Рівняння \n• Дроби\n2-цифрові числа')).toEqual(['Дроби', 'Рівняння', '2-цифрові числа'])
  })

  it('move one place, and nowhere past the ends', () => {
    const g = goal('g', { topics: topics('a', 'b', 'c') })
    expect(titles(moveTopic(g, 'c', -1))).toEqual(['a', 'c', 'b'])
    expect(titles(moveTopic(g, 'a', -1))).toEqual(['a', 'b', 'c'])
    expect(titles(moveTopic(g, 'c', 1))).toEqual(['a', 'b', 'c'])
    expect(moveItem(g.topics, 'c', -1).map((x) => x.id)).toEqual(['c', 'b'])
  })

  it('move even when two devices gave them the same number', () => {
    const g = goal('g', { topics: topics('a', 'b', 'c').map((x) => ({ ...x, order: 1 })) })
    expect(titles(moveTopic(g, 'b', 1))).toEqual(['a', 'c', 'b'])
  })

  it('pass over the learnt ones when moved', () => {
    const g = goal('g', { topics: topics('a', 'b', 'c').map((x) => (x.id === 'b' ? { ...x, doneAt: '2026-01-01' } : x)) })
    expect(openTopics(moveTopic(g, 'c', -1)).map((x) => x.id)).toEqual(['c', 'a'])
  })

  it('go on to the next goal unless learnt', () => {
    const from = goal('from', { topics: topics('a', 'b', 'c').map((x) => (x.id === 'a' ? { ...x, doneAt: '2026-01-01' } : x)) })
    const moved = carryTopics(from, addTopics(goal('to'), ['x'], () => 'x'))
    expect(titles(moved.from)).toEqual(['a'])
    expect(titles(moved.to)).toEqual(['x', 'b', 'c'])
    expect(openTopics(moved.from)).toEqual([])
  })
})

describe('a goal changed on two devices', () => {
  const base: Version = { doc: goal('g', { topics: topics('a', 'b') }), times: { '*': 1 } }
  const change = (patch: Partial<Goal>, at: number): Version => {
    const doc = { ...base.doc, ...patch } as Goal
    return { doc, times: stamp('goals', base, doc, at) }
  }
  const list = topics('a', 'b')

  it('keeps topics ticked, added and removed on either', () => {
    const mine = change({ topics: [{ ...list[0], doneAt: '2026-01-02' }, list[1], { id: 'c', title: 'c', order: 3 }] }, 10)
    const theirs = change({ title: 'new', topics: [list[0]] }, 20)
    const { doc, lost } = merge('goals', base, mine, theirs)
    expect(doc).toEqual({ ...base.doc, title: 'new', topics: [{ ...list[0], doneAt: '2026-01-02' }, { id: 'c', title: 'c', order: 3 }] })
    expect(lost).toEqual([])
  })

  it('takes its state together with the dates', () => {
    const mine = change({ state: 'now', startedAt: '2026-01-05' }, 10)
    const theirs = change({ state: 'done', doneAt: '2026-01-06' }, 20)
    const merged = merge('goals', base, mine, theirs)
    expect(merged.doc).toEqual(theirs.doc)
    expect(merged.lost).toEqual(['state'])
  })

  it('stays a sound record when all topics are gone', () => {
    const { doc } = merge('goals', base, change({ topics: [] }, 10), change({ title: 'new' }, 20))
    expect(doc).toMatchObject({ title: 'new', topics: [] })
    expect(isValidRecord('goals', doc)).toBe(true)
  })
})

it('refuses goals that the screens could not show', () => {
  expect(isValidRecord('goals', goal('g', { topics: topics('a') }))).toBe(true)
  expect(isValidRecord('goals', { ...goal('g'), topics: undefined })).toBe(false)
  expect(isValidRecord('goals', { ...goal('g'), state: 'later' })).toBe(false)
  expect(isValidRecord('goals', goal('g', { topics: [{ id: 'a', title: 'a', order: 1, doneAt: '2026-13-01' }] }))).toBe(false)
})
