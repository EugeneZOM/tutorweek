import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addTopics, editTopic, moveTopic, openTopics, topicsOf } from '../domain/goals'
import type { AppData, Goal, Lesson, Payment, Student } from '../domain/types'
import { EncryptedStore, type SealedRecord, type SealedRecords } from './encryptedStore'
import { onDataError } from './errors'
import { onLostChanges, type LostChange } from './lostChanges'
import { MemoryOutbox, type Outbox } from './outbox'
import { Vault, newCode } from './vault'

/** The server: devices share it. */
class Memory implements SealedRecords {
  docs = new Map<string, string>()
  private listeners = new Set<(r: SealedRecord[]) => void>()
  watch(cb: (r: SealedRecord[]) => void, onSynced?: (synced: boolean) => void) {
    this.listeners.add(cb)
    cb(this.all())
    onSynced?.(true)
    return () => void this.listeners.delete(cb)
  }
  async fetch() {
    return this.all()
  }
  async exchange(names: string[], decide: (found: Map<string, string | null>) => Promise<Map<string, string | null>>) {
    for (const [name, text] of await decide(new Map(names.map((n) => [n, this.docs.get(n) ?? null])))) {
      if (text === null) this.docs.delete(name)
      else this.docs.set(name, text)
    }
    this.emit()
  }
  set({ name, text }: SealedRecord) {
    this.docs.set(name, text)
    this.emit()
  }
  async discard(names: string[]) {
    for (const name of names) this.docs.delete(name)
    this.emit()
  }
  emit() {
    for (const l of this.listeners) l(this.all())
  }
  private all = () => [...this.docs].map(([name, text]) => ({ name, text }))
}

/** One device's connection to the server; without it the device sees what it saw last. */
class Connection implements SealedRecords {
  down = false
  /** the change arrives, its answer does not */
  loseAnswer = false
  exchanges = 0
  /** runs while a change is on its way */
  meanwhile: (() => Promise<void>) | null = null
  private readonly server: Memory
  private refresh = () => {}
  constructor(server: Memory) {
    this.server = server
  }
  private check() {
    if (this.down) throw Object.assign(new Error('offline'), { code: 'unavailable' })
  }
  watch(cb: (r: SealedRecord[]) => void, onSynced?: (synced: boolean) => void) {
    const stop = this.server.watch((r) => !this.down && cb(r))
    this.refresh = () => {
      void this.server.fetch().then(cb)
      onSynced?.(true)
    }
    onSynced?.(true)
    this.goOffline = () => onSynced?.(false)
    return stop
  }
  private goOffline = () => {}
  offline() {
    this.down = true
    this.goOffline()
  }
  online() {
    this.down = false
    this.refresh()
  }
  async fetch() {
    this.check()
    return this.server.fetch()
  }
  async exchange(...[names, decide]: Parameters<SealedRecords['exchange']>) {
    this.check()
    this.exchanges++
    await this.server.exchange(names, async (found) => {
      const changes = await decide(found)
      await this.meanwhile?.()
      return changes
    })
    if (this.loseAnswer) {
      this.loseAnswer = false
      throw Object.assign(new Error('no answer'), { code: 'unavailable' })
    }
  }
  discard = (names: string[]) => this.server.discard(names)
}

const newVault = async () => (await Vault.open(await newCode()))!

async function setup() {
  const memory = new Memory()
  const vault = await newVault()
  const unseal = vi.spyOn(vault, 'unseal')
  const store = new EncryptedStore(memory, vault)
  let data: AppData | undefined
  const stop = store.subscribe((d) => (data = d))
  await vi.waitFor(() => expect(data).toBeDefined())
  return { memory, store, stop, unseal, data: () => data }
}

const student = { id: 'st1', name: 'Petro Secret', prices: [], archived: false, note: undefined }

describe('EncryptedStore', () => {
  it('shows what was saved and keeps it unreadable outside', async () => {
    const { memory, store, data } = await setup()
    await store.put('students', student)
    await vi.waitFor(() => expect(data()?.students).toEqual([{ id: 'st1', name: 'Petro Secret', prices: [], archived: false }]))
    await vi.waitFor(() => expect(memory.docs.size).toBe(1))
    const [[name, text]] = [...memory.docs]
    expect(name + atob(text)).not.toMatch(/Petro|st1|students/)
  })

  it('replaces and removes a record, in the order of the changes', async () => {
    const { memory, store, data } = await setup()
    void store.put('students', { ...student, note: 'x'.repeat(200_000) })
    void store.put('students', { ...student, note: 'last' })
    void store.put('notes', { id: 'n1', text: 'gone', date: '2026-01-01T10:00' })
    await store.remove('notes', 'n1')
    await vi.waitFor(() => expect(data()?.students[0]?.note).toBe('last'))
    await vi.waitFor(() => expect(memory.docs.size).toBe(1))
    expect(data()?.notes).toEqual([])
  })

  it('reports a record it cannot open and shows the rest', async () => {
    const { memory, store, data } = await setup()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const errors: string[] = []
    const off = onDataError((e) => errors.push(e))
    await store.put('students', student)
    await vi.waitFor(() => expect(memory.docs.size).toBe(1))
    memory.set({ name: 'foreign', text: btoa('not sealed with this key, long enough') })
    await vi.waitFor(() => expect(errors).toEqual(['decrypt']))
    await vi.waitFor(() => expect(data()?.students).toHaveLength(1))
    off()
    // only the record that does not open goes
    expect(store.undecryptable()).toBe(1)
    await store.discardUndecryptable()
    await vi.waitFor(() => expect(store.undecryptable()).toBe(0))
    expect([...memory.docs.keys()]).not.toContain('foreign')
    expect(memory.docs.size).toBe(1)
  })

  it('opens each record once in a burst of changes', async () => {
    const { store, data, unseal } = await setup()
    await Promise.all(Array.from({ length: 200 }, (_, i) => store.put('notes', { id: `n${i}`, text: 'x', date: '2026-01-01T10:00' })))
    await vi.waitFor(() => expect(data()?.notes).toHaveLength(200))
    expect(unseal.mock.calls.length).toBeLessThan(1000)
  })

  it('is silent after unsubscribing', async () => {
    const { store, stop, data } = await setup()
    await vi.waitFor(() => expect(data()).toBeDefined())
    stop()
    await store.put('students', student as Student)
    await new Promise((r) => setTimeout(r, 20))
    expect(data()?.students).toEqual([])
  })
})

describe('two devices', () => {
  const anna: Student = { id: 's1', name: 'Anna', phone: '1', prices: [{ from: '2026-01-01', amount: 500 }], archived: false }
  const lesson: Lesson = { id: 'l1', studentId: 's1', start: '2026-12-01T10:00', duration: 60, status: 'planned' }
  const payment: Payment = { id: 'p1', studentId: 's1', date: '2026-12-01', kind: 'money', amount: 500 }

  let server: Memory
  let vault: Vault
  let clock: number
  let lost: LostChange[]
  let stops: (() => void)[]
  beforeEach(async () => {
    server = new Memory()
    vault = await newVault()
    lost = []
    stops = [onLostChanges((l) => lost.push(...l))]
    clock = 1000
    vi.spyOn(Date, 'now').mockImplementation(() => ++clock)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => {
    for (const stop of stops) stop()
    vi.restoreAllMocks()
  })

  async function device(outbox: Outbox = new MemoryOutbox()) {
    const net = new Connection(server)
    const store = new EncryptedStore(net, vault, Promise.resolve(outbox))
    let data: AppData | undefined
    const stop = store.subscribe((d) => (data = d))
    stops.push(stop)
    await vi.waitFor(() => expect(data).toBeDefined())
    return { net, store, outbox, stop, data: () => data!, student: () => data!.students[0], sent: () => vi.waitFor(async () => expect((await outbox.all()).filter((e) => !e.done)).toEqual([])) }
  }
  type Device = Awaited<ReturnType<typeof device>>
  async function pair() {
    const [a, b] = [await device(), await device()]
    await a.store.put('students', anna)
    await a.store.put('lessons', lesson)
    await vi.waitFor(() => expect(b.data().lessons).toHaveLength(1))
    await a.sent()
    return [a, b]
  }
  const same = async (a: Device, b: Device, check: (d: AppData) => void) => {
    await a.sent()
    await b.sent()
    await vi.waitFor(() => {
      check(a.data())
      expect(a.data()).toEqual(b.data())
    })
  }

  it('keep the later edit, though the earlier one arrives last', async () => {
    const [a, b] = await pair()
    a.net.offline()
    await a.store.put('students', { ...a.student(), phone: 'early' })
    await vi.waitFor(() => expect(a.student().phone).toBe('early'))
    await b.store.put('students', { ...b.student(), phone: 'late' })
    await b.sent()
    expect(a.student().phone).toBe('early')
    a.net.online()
    await same(a, b, (d) => expect(d.students[0].phone).toBe('late'))
    expect(lost).toEqual([{ collection: 'students', doc: { ...anna, phone: 'early' }, reason: 'changed', parts: ['phone'] }])
  })

  it('keep a new phone from one and a new price from the other', async () => {
    const [a, b] = await pair()
    a.net.offline()
    await a.store.put('students', { ...a.student(), phone: '2' })
    await b.store.put('students', { ...b.student(), prices: [...anna.prices, { from: '2026-12-01', amount: 700 }] })
    await b.sent()
    a.net.online()
    await same(a, b, (d) => expect(d.students[0]).toMatchObject({ phone: '2', prices: [{ amount: 500 }, { amount: 700 }] }))
    expect(lost).toEqual([])
  })

  it('keep topics learnt, added and moved in one goal on both', async () => {
    const [a, b] = await pair()
    const goal: Goal = { id: 'g1', studentId: 's1', title: 'Exam', state: 'now', order: 1, topics: ['x', 'y', 'z'].map((id, i) => ({ id, title: id, order: i + 1 })) }
    await a.store.put('goals', goal)
    await vi.waitFor(() => expect(b.data().goals).toHaveLength(1))
    a.net.offline()
    await a.store.put('goals', editTopic(goal, 'x', { doneAt: '2026-12-01' }))
    await b.store.put('goals', addTopics(moveTopic(goal, 'z', -1), ['new'], () => 'n'))
    await b.sent()
    a.net.online()
    await same(a, b, (d) => {
      expect(topicsOf(d.goals[0]).map((x) => x.id)).toEqual(['x', 'z', 'y', 'n'])
      expect(openTopics(d.goals[0]).map((x) => x.id)).toEqual(['z', 'y', 'n'])
    })
    expect(lost).toEqual([])
  })

  it('keep a record edited after it was removed elsewhere, and remove one that was not', async () => {
    const [a, b] = await pair()
    a.net.offline()
    await a.store.remove('lessons', 'l1')
    await b.store.put('lessons', { ...lesson, note: 'later' })
    await b.sent()
    a.net.online()
    await same(a, b, (d) => expect(d.lessons).toMatchObject([{ note: 'later' }]))
    expect(lost).toMatchObject([{ reason: 'kept', doc: { id: 'l1' } }])
    a.net.offline()
    await b.store.put('lessons', { ...lesson, note: 'earlier' })
    await b.sent()
    await a.store.remove('lessons', 'l1')
    a.net.online()
    await same(a, b, (d) => expect(d.lessons).toEqual([]))
  })

  it('do not bring back what was deleted', async () => {
    const [a, b] = await pair()
    a.net.offline()
    await a.store.put('lessons', { ...lesson, status: 'missed' })
    await a.store.put('payments', payment)
    await b.store.remove('lessons', 'l1')
    await b.store.remove('students', 's1')
    await b.sent()
    a.net.online()
    await same(a, b, (d) => expect(d).toMatchObject({ students: [], lessons: [], payments: [] }))
    expect(lost.map((l) => [l.reason, l.doc.id])).toEqual([['deleted', 'l1'], ['deleted', 'p1']])
    expect(server.docs.size).toBe(0)
  })

  it('keep the whole student if the other device has worked with them since', async () => {
    const [a, b] = await pair()
    a.net.offline()
    for (const [c, id] of [['lessons', 'l1'], ['students', 's1']] as const) await a.store.remove(c, id)
    await b.store.put('payments', payment)
    await b.sent()
    a.net.online()
    await same(a, b, (d) => expect(d).toMatchObject({ students: [{ id: 's1' }], lessons: [{ id: 'l1' }], payments: [{ id: 'p1' }] }))
    expect(lost).toMatchObject([{ collection: 'students', reason: 'kept', doc: { name: 'Anna' } }])
  })

  it('remove a student and add one with a payment, in the right order', async () => {
    const [a, b] = await pair()
    a.net.offline()
    for (const [c, id] of [['lessons', 'l1'], ['students', 's1']] as const) await a.store.remove(c, id)
    await a.store.put('students', { ...anna, id: 's0' })
    await a.store.put('payments', { ...payment, studentId: 's0' })
    await a.store.put('students', { ...anna, id: 's0', name: 'Olha' })
    a.net.online()
    await same(a, b, (d) => expect(d).toMatchObject({ students: [{ name: 'Olha' }], lessons: [], payments: [{ studentId: 's0' }] }))
    expect(lost).toEqual([])
  })

  it('take an answer that got lost for what it is', async () => {
    const [a, b] = await pair()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    a.net.loseAnswer = true
    await a.store.put('lessons', { ...lesson, id: 'l2' })
    await a.store.remove('lessons', 'l1')
    await vi.advanceTimersByTimeAsync(5000)
    vi.useRealTimers()
    await same(a, b, (d) => expect(d.lessons).toMatchObject([{ id: 'l2' }]))
    expect(lost).toEqual([])
  })

  it('send a change made while the one before is on its way', async () => {
    const [a, b] = await pair()
    a.net.meanwhile = async () => {
      a.net.meanwhile = null
      await a.store.put('students', { ...anna, phone: '1', note: 'second' })
    }
    await a.store.put('students', { ...anna, phone: '2' })
    await same(a, b, (d) => expect(d.students[0]).toEqual({ ...anna, note: 'second' }))
    expect(lost).toEqual([])
  })

  it('add again what was removed', async () => {
    const [a, b] = await pair()
    a.net.offline()
    await a.store.remove('lessons', 'l1')
    await a.store.put('lessons', { ...lesson, status: 'cancelled' })
    a.net.online()
    await same(a, b, (d) => expect(d.lessons).toMatchObject([{ status: 'cancelled' }]))
    await a.store.remove('lessons', 'l1')
    await a.sent()
    await a.store.put('lessons', lesson)
    await same(a, b, (d) => expect(d.lessons).toEqual([lesson]))
    expect(lost).toEqual([])
  })

  it('tell how many changes wait for the connection', async () => {
    const [a] = await pair()
    let waiting = -1
    const stop = a.store.watchUnsent((n) => (waiting = n))
    expect(waiting).toBe(0)
    a.net.down = true
    await a.store.put('students', { ...anna, name: 'Anna B' })
    await a.store.put('lessons', { ...lesson, note: 'Fractions' })
    expect(waiting).toBe(2)
    a.net.down = false
    await a.store.put('students', { ...anna, name: 'Anna C' })
    await vi.waitFor(() => expect(waiting).toBe(0))
    stop()
  })

  it('keep unsent changes over a restart', async () => {
    const [a, b] = await pair()
    a.net.offline()
    await a.store.put('students', { ...anna, phone: '2' })
    a.stop()
    const again = await device(a.outbox)
    await same(again, b, (d) => expect(d.students[0].phone).toBe('2'))
  })

  it('send nothing when nothing has changed', async () => {
    const [a] = await pair()
    const before = a.net.exchanges
    await a.store.put('students', { ...anna })
    expect((await a.outbox.all()).filter((e) => !e.done)).toEqual([])
    expect(a.net.exchanges).toBe(before)
  })

  it('send a large restore in parts', async () => {
    const [a, b] = await pair()
    const before = a.net.exchanges
    a.net.offline()
    for (let i = 0; i < 250; i++) await a.store.put('lessons', { ...lesson, id: `n${i}` })
    a.net.online()
    await same(a, b, (d) => expect(d.lessons).toHaveLength(251))
    expect(a.net.exchanges - before).toBe(3)
  })
})
