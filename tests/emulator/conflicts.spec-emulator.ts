import { collection, doc, getDocs, setDoc, type Firestore } from 'firebase/firestore'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { EncryptedStore, type SealedRecords } from '../../src/data/encryptedStore'
import { keyAccess, sealedRecords } from '../../src/data/firebase'
import { MemoryOutbox } from '../../src/data/outbox'
import { Vault, newCode } from '../../src/data/vault'
import type { AppData, Lesson, Student } from '../../src/domain/types'
import { closeAll, dbOf, wipe } from './emulator'

// the app's own code and the real access rules; "offline" is made up, as both devices share one connection
vi.mock('../../src/data/config', () => ({ config: { projectId: 'demo-tutorweek', apiKey: 'fake' } }))
vi.mock('firebase/firestore', async (original) => {
  const real = await original<typeof import('firebase/firestore')>()
  const { toEmulator } = await import('./emulator')
  return {
    ...real,
    persistentMultipleTabManager: () => undefined,
    persistentLocalCache: () => real.memoryLocalCache(),
    initializeFirestore: (...args: Parameters<typeof real.initializeFirestore>) => toEmulator(real.initializeFirestore(...args), 'me'),
  }
})

const anna: Student = { id: 's1', name: 'Anna', phone: '1', prices: [{ from: '2026-01-01', amount: 500 }], archived: false }
const lesson: Lesson = { id: 'l1', studentId: 's1', start: '2026-12-01T10:00', duration: 60, status: 'planned' }

let admin: Firestore
let vault: Vault
let stops: (() => void)[]
beforeAll(() => {
  admin = dbOf('owner')
})
beforeEach(async () => {
  await wipe()
  stops = []
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vault = (await Vault.open(await newCode()))!
  await keyAccess('me').claim(vault)
})
afterEach(() => {
  for (const stop of stops) stop()
})
afterAll(closeAll)

async function device() {
  const net = { down: false, loseAnswer: false }
  const real = sealedRecords('me', vault.keyId)
  const records: SealedRecords = {
    ...real,
    async exchange(...args) {
      if (net.down) throw Object.assign(new Error('offline'), { code: 'unavailable' })
      await real.exchange(...args)
      if (net.loseAnswer) {
        net.loseAnswer = false
        throw Object.assign(new Error('no answer'), { code: 'unavailable' })
      }
    },
  }
  const outbox = new MemoryOutbox()
  const store = new EncryptedStore(records, vault, Promise.resolve(outbox))
  let data: AppData | undefined
  stops.push(store.subscribe((d) => (data = d)))
  await vi.waitFor(() => expect(data).toBeDefined(), 10_000)
  const sent = () => vi.waitFor(async () => expect((await outbox.all()).filter((e) => !e.done)).toEqual([]), 15_000)
  return { net, store, sent, data: () => data! }
}
async function onServer() {
  const { docs } = await getDocs(collection(admin, 'users/me/records'))
  const all = (await Promise.all(docs.map((d) => vault.unseal(d.id, d.data().text)))) as { collection: string; doc: Student & Lesson }[]
  return Object.fromEntries(all.map((r) => [r.doc.id, r.doc]))
}

describe('changes from two devices on a real Firestore', () => {
  it('come together, the later edit staying, whatever the order they arrive in', async () => {
    const [a, b] = [await device(), await device()]
    await a.store.put('students', anna)
    await a.store.put('lessons', lesson)
    await a.sent()
    await vi.waitFor(() => expect(b.data().lessons).toHaveLength(1), 10_000)
    a.net.down = true
    await a.store.put('students', { ...anna, phone: 'early', birthday: '2010-01-01' })
    await a.store.put('lessons', { ...lesson, status: 'missed' })
    await b.store.put('students', { ...anna, phone: 'late', prices: [...anna.prices, { from: '2026-12-01', amount: 700 }] })
    await b.store.remove('lessons', 'l1')
    await b.sent()
    expect(a.data().students[0].phone).toBe('early')
    a.net.down = false
    await a.sent()
    expect(await onServer()).toEqual({ s1: { ...anna, phone: 'late', birthday: '2010-01-01', prices: [...anna.prices, { from: '2026-12-01', amount: 700 }] } })
    await vi.waitFor(() => expect(a.data()).toEqual(b.data()), 10_000)
  })

  it('are not lost when both send at once', async () => {
    const [a, b] = [await device(), await device()]
    await a.store.put('students', anna)
    await vi.waitFor(() => expect(b.data().students).toHaveLength(1), 10_000)
    await Promise.all([a.store.put('students', { ...anna, phone: '2' }), b.store.put('students', { ...anna, note: 'x' })])
    await Promise.all([a.sent(), b.sent()])
    expect(await onServer()).toEqual({ s1: { ...anna, phone: '2', note: 'x' } })
  })

  it('arrive once when the answer gets lost', async () => {
    const a = await device()
    a.net.loseAnswer = true
    await a.store.put('students', anna)
    await a.sent()
    expect(await onServer()).toEqual({ s1: anna })
  })

  it('go in by hundreds, new students first', async () => {
    const a = await device()
    a.net.down = true
    await a.store.put('students', anna)
    for (let i = 0; i < 250; i++) await a.store.put('lessons', { ...lesson, id: `n${i}` })
    a.net.down = false
    await a.sent()
    expect(Object.keys(await onServer())).toHaveLength(251)
  })

  it('stay here once the account has another key', async () => {
    const a = await device()
    await setDoc(doc(admin, 'users/me/meta/vault'), { keyId: 'another' })
    await a.store.put('students', anna)
    await new Promise((r) => setTimeout(r, 1000))
    expect(await onServer()).toEqual({})
    expect(a.data().students).toHaveLength(1)
  })
})
