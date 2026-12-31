import { describe, expect, it } from 'vitest'
import type { AppData, CollectionName, Payment, Schedule, Student } from '../domain/types'
import { settlingStore } from './settlingStore'
import { emptyData, type Doc, type Store } from './store'

/** Like the cloud: what was written is seen only a little later. */
class SlowStore implements Store {
  data: AppData
  private listener: (data: AppData) => void = () => {}
  constructor(data: Partial<AppData>) {
    this.data = { ...emptyData(), ...data }
  }
  subscribe(cb: (data: AppData) => void) {
    this.listener = cb
    cb(this.data)
    return () => {}
  }
  async put<T extends Doc>(name: CollectionName, doc: T) {
    this.data = { ...this.data, [name]: [...(this.data[name] as Doc[]).filter((d) => d.id !== doc.id), doc] }
  }
  async remove(name: CollectionName, id: string) {
    this.data = { ...this.data, [name]: (this.data[name] as Doc[]).filter((d) => d.id !== id) }
  }
  arrive() {
    this.listener(this.data)
  }
}

const student: Student = { id: 's1', name: 'A', prices: [{ from: '2026-01-01', amount: 500 }], archived: false }
const payment: Payment = { id: 'p1', studentId: 's1', date: '2026-09-01', kind: 'money', amount: 500 }
/** as an early version saved it: without a start */
const undated = (id: string, weekday = 1) => ({ id, studentId: 's1', weekday, time: '10:00', duration: 60 }) as Schedule

function setup(schedules: Schedule[]) {
  const raw = new SlowStore({ students: [student], payments: [payment], schedules })
  const byId = (id: string) => raw.data.schedules.find((s) => s.id === id)
  const store = settlingStore(raw)
  store.subscribe(() => {})
  return { raw, byId, store }
}

describe('weekly days without a start', () => {
  it('get it written down before the first change', () => {
    const { store, byId } = setup([undated('a'), undated('b', 2)])
    void store.remove('payments', 'p1')
    expect([byId('a')?.from, byId('b')?.from]).toEqual(['2026-09-01', '2026-09-01'])
  })

  it('stay closed when more is written before the change is seen', () => {
    const { store, byId } = setup([undated('a'), undated('b', 2)])
    void store.put('schedules', { ...undated('a'), to: '2026-12-01' })
    void store.put('schedules', { ...undated('b', 2), to: '2026-12-01' })
    void store.put('students', { ...student, endedAt: '2026-12-01' })
    expect(byId('a')).toMatchObject({ from: '2026-09-01', to: '2026-12-01' })
    expect(byId('b')).toMatchObject({ from: '2026-09-01', to: '2026-12-01' })
  })

  it('do not come back with a deleted student', () => {
    const { raw, store } = setup([undated('a'), undated('b', 2)])
    for (const id of ['a', 'b']) void store.remove('schedules', id)
    void store.remove('payments', 'p1')
    void store.remove('students', 's1')
    expect(raw.data).toEqual(emptyData())
  })

  it('get the same start when changed again before it is seen', () => {
    const { store, byId } = setup([undated('a')])
    void store.put('payments', { ...payment, id: 'p0', date: '2026-08-01' })
    void store.put('schedules', { ...undated('a'), duration: 90 })
    expect(byId('a')).toMatchObject({ from: '2026-09-01', duration: 90 })
  })

  it('are settled anew when a backup brings one back', () => {
    const { raw, store, byId } = setup([undated('a')])
    void store.put('students', student)
    raw.arrive()
    void store.put('students', student)
    void raw.put('schedules', undated('a'))
    raw.arrive()
    void store.put('students', student)
    expect(byId('a')?.from).toBe('2026-09-01')
  })
})
