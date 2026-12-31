import { describe, expect, it } from 'vitest'
import { editOver, latestOf, stillWaits } from './goalEdits'
import { openTopics, toggleTopic } from './goals'
import type { Goal } from './types'

const goal: Goal = { id: 'g', studentId: 's', title: 'Exam', state: 'now', order: 1, topics: ['a', 'b'].map((id, i) => ({ id, title: id, order: i + 1 })) }
const tick = (id: string) => (g: Goal) => toggleTopic(g, id, '2026-12-01')
const open = (g: Goal) => openTopics(g).map((x) => x.id)

describe('edits of a goal one right after another', () => {
  it('build on each other before the data shows them', () => {
    const one = editOver(goal, undefined, tick('a'), 1000)
    expect(open(editOver(goal, one, tick('b'), 1100).doc)).toEqual([])
  })

  it('keep what another device changed in between', () => {
    const one = editOver(goal, undefined, tick('a'), 1000)
    const two = editOver({ ...goal, title: 'Final exam' }, one, tick('b'), 1100)
    expect(two.doc.title).toBe('Final exam')
    expect(open(two.doc)).toEqual([])
  })

  it('wait for the data however slow it is, but not once it shows them', () => {
    const one = editOver(goal, undefined, tick('a'), 1000)
    expect(stillWaits(goal, one, 60_000)).toBe(true)
    expect(stillWaits(one.doc, one, 60_000)).toBe(false)
  })

  it('undo a tick, whichever step the data shows', () => {
    const on = editOver(goal, undefined, tick('a'), 1000)
    const off = editOver(goal, on, tick('a'), 1100)
    expect(open(off.doc)).toEqual(['a', 'b'])
    expect(open(latestOf(on.doc, off).doc)).toEqual(['a', 'b'])
    expect(open(editOver(on.doc, off, tick('b'), 1200).doc)).toEqual(['a'])
  })
})
