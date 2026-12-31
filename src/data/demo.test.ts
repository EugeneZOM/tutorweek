import { describe, expect, it } from 'vitest'
import { isTrialMode, removeDemoData, withTrialMark } from './demo'
import { emptyData, type Store } from './store'

const student = (id: string, demo?: boolean) => ({ id, name: id, prices: [], archived: false, demo })

describe('trial mode', () => {
  const trial = { ...emptyData(), students: [student('d', true)] }

  it('marks new records and keeps the mark on edits', () => {
    expect(isTrialMode(trial)).toBe(true)
    expect(withTrialMark<{ id: string; demo?: boolean }>(trial, 'students', { id: 'new' }).demo).toBe(true)
    expect(withTrialMark<{ id: string; demo?: boolean }>(trial, 'students', { id: 'd' }).demo).toBe(true)
  })

  it('leaves real records unmarked', () => {
    const mixed = { ...trial, students: [...trial.students, student('r')] }
    expect(isTrialMode(mixed)).toBe(false)
    expect(withTrialMark<{ id: string; demo?: boolean }>(mixed, 'students', { id: 'new' }).demo).toBeUndefined()
    expect(withTrialMark<{ id: string; demo?: boolean }>(mixed, 'students', { id: 'r' }).demo).toBeUndefined()
    expect(isTrialMode(emptyData())).toBe(false)
  })

  it('keeps a demo subject that a real student uses', async () => {
    const calls: string[] = []
    const store: Store = {
      subscribe: () => () => {},
      put: async (name, d) => void calls.push(`put ${name} ${d.id}`),
      remove: async (name, id) => void calls.push(`remove ${name} ${id}`),
    }
    await removeDemoData(store, {
      ...emptyData(),
      subjects: [
        { id: 'used', name: 'A', color: 'sky', demo: true },
        { id: 'unused', name: 'B', color: 'sky', demo: true },
        { id: 'goal', name: 'C', color: 'sky', demo: true },
      ],
      students: [student('d', true), student('r')],
      schedules: [{ id: 's', studentId: 'r', weekday: 1, time: '10:00', duration: 60, from: '2026-01-01', subjectId: 'used' }],
      goals: [
        { id: 'g', studentId: 'r', title: 'G', subjectId: 'goal', state: 'now', order: 1, topics: [] },
        { id: 'dg', studentId: 'd', title: 'D', subjectId: 'unused', state: 'now', order: 1, topics: [] },
      ],
    })
    expect(calls).toEqual(['put subjects used', 'put subjects goal', 'remove subjects unused', 'remove students d', 'remove goals dg'])
  })
})
