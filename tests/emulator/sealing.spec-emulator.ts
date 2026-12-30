import { collection, doc, getDoc, getDocs, setDoc, writeBatch, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { EncryptedStore, sealRecord } from '../../src/data/encryptedStore'
import { calendarAccess, keyAccess, sealOldRecords, sealedRecords, watchKeyChange } from '../../src/data/firebase'
import { Vault, newCode } from '../../src/data/vault'
import type { AppData } from '../../src/domain/types'
import { closeAll, dbOf, wipe } from './emulator'

// the app's own code, connected to the emulator as the user "me"; Node has no IndexedDB for the offline copy
vi.mock('../../src/data/config', () => ({ config: { projectId: 'demo-tutorweek', apiKey: 'fake' } }))
vi.mock('firebase/auth', async (original) => ({
  ...(await original<typeof import('firebase/auth')>()),
  getAuth: () => ({ currentUser: { getIdToken: async () => 'owner' } }),
}))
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

let admin: Firestore
const access = keyAccess('me')
const newVault = async () => (await Vault.open(await newCode()))!
const PLAIN = ['students', 'lessons', 'payments']

async function plainLeft() {
  return (await Promise.all(PLAIN.map((c) => getDocs(collection(admin, `users/me/${c}`))))).reduce((n, s) => n + s.size, 0)
}
async function opened(vault: Vault) {
  const { docs } = await getDocs(collection(admin, 'users/me/records'))
  return Promise.all(docs.map((d) => vault.unseal(d.id, d.data().text))) as Promise<{ collection: string; doc: Record<string, unknown> }[]>
}

beforeAll(() => {
  admin = dbOf('owner')
})
beforeEach(async () => {
  await wipe()
  const batch = writeBatch(admin)
  batch.set(doc(admin, 'users/me/students/st1'), { name: 'Петрик', prices: [{ from: '2000-01-01', amount: 500 }], archived: false })
  for (let i = 0; i < 250; i++) batch.set(doc(admin, `users/me/lessons/l${i}`), { studentId: 'st1', price: i, note: 'секрет' })
  batch.set(doc(admin, 'users/other/students/x'), { name: 'Not mine' })
  await batch.commit()
})
afterAll(closeAll)

describe('sealing on a real Firestore', () => {
  it('moves everything, within the limits and the rules', async () => {
    const vault = await newVault()
    expect(await access.currentKeyId()).toBeNull()
    expect(await access.claim(vault)).toBe(vault.keyId)
    await access.sealOldRecords(vault)
    expect(await plainLeft()).toBe(0)
    const all = await opened(vault)
    expect(all).toHaveLength(251)
    expect(all).toContainEqual({ collection: 'students', doc: { id: 'st1', name: 'Петрик', prices: [{ from: '2000-01-01', amount: 500 }], archived: false } })
    for (const d of (await getDocs(collection(admin, 'users/me/records'))).docs) {
      expect(d.id).toMatch(/^[0-9a-f]{40}$/)
      expect(Object.keys(d.data())).toEqual(['text'])
      // the bytes, not base64: a short word turns up in that by chance
      const bytes = Buffer.from(d.data().text, 'base64')
      for (const word of ['Петрик', 'секрет', 'studentId', 'prices']) expect(bytes.includes(word)).toBe(false)
    }
    expect((await getDoc(doc(admin, 'users/me/meta/vault'))).data()).toEqual({ keyId: vault.keyId, moved: true })
    expect((await getDoc(doc(admin, 'users/other/students/x'))).exists()).toBe(true)
  })

  it('survives two devices moving at once', async () => {
    const vault = await newVault()
    await access.claim(vault)
    await Promise.all([sealOldRecords('me', vault), sealOldRecords('me', vault)])
    expect(await plainLeft()).toBe(0)
    expect(await opened(vault)).toHaveLength(251)
  })

  it('lets one key win when two devices create them at once', async () => {
    const vaults = await Promise.all([newVault(), newVault()])
    const winners = await Promise.all(vaults.map((v) => access.claim(v)))
    expect(winners[0]).toBe(winners[1])
    const loser = vaults.find((v) => v.keyId !== winners[0])!
    await expect(sealOldRecords('me', loser)).rejects.toThrow()
    expect(await plainLeft()).toBe(251)
  })

  it('keeps the later change when both versions edited the same record', async () => {
    const vault = await newVault()
    await access.claim(vault)
    await sealOldRecords('me', vault)
    const here = async (id: string) => {
      const { name, text } = await sealRecord(vault, 'lessons', { id, price: 'here' } as { id: string })
      await setDoc(doc(admin, `users/me/records/${name}`), { text })
    }
    const old = (id: string) => setDoc(doc(admin, `users/me/lessons/${id}`), { price: 'old version' })
    await old('l1')
    await here('l1')
    await here('l2')
    await old('l2')
    await sealOldRecords('me', vault)
    expect(await plainLeft()).toBe(0)
    const price = Object.fromEntries((await opened(vault)).map((r) => [r.doc.id, r.doc.price]))
    expect([price.l1, price.l2, price.l3]).toEqual(['here', 'old version', 3])
  })

  it('takes over what an old version writes later, but not its demo data', async () => {
    const vault = await newVault()
    await access.claim(vault)
    await sealOldRecords('me', vault)
    await setDoc(doc(admin, 'users/me/lessons/l1'), { studentId: 'st1', price: 999 })
    await setDoc(doc(admin, 'users/me/students/demo'), { name: 'Demo', demo: true })
    await sealOldRecords('me', vault)
    expect(await plainLeft()).toBe(0)
    const all = await opened(vault)
    expect(all).toHaveLength(251)
    expect(all.find((r) => r.doc.id === 'l1')?.doc.price).toBe(999)
  })

  it('saves, changes and removes records through the store', async () => {
    const vault = await newVault()
    await access.claim(vault)
    await sealOldRecords('me', vault)
    const store = new EncryptedStore(sealedRecords('me', vault.keyId), vault)
    let data: AppData | undefined
    const stop = store.subscribe((d) => (data = d))
    await vi.waitFor(() => expect(data?.lessons).toHaveLength(250), 10_000)
    await store.put('students', { ...data!.students[0], name: 'Марія' })
    await store.remove('lessons', 'l0')
    await vi.waitFor(async () => {
      const all = await opened(vault)
      expect(all).toHaveLength(250)
      expect(all.find((r) => r.collection === 'students')?.doc.name).toBe('Марія')
    }, 10_000)
    expect(data?.lessons).toHaveLength(249)
    stop()
  })

  it('seals the calendar settings together with the records', async () => {
    const vault = await newVault()
    const plain = { enabled: true, syncedKey: 'Петрик' }
    await setDoc(doc(admin, 'users/me/meta/calendar'), plain)
    await access.claim(vault)
    await sealOldRecords('me', vault)
    const { text, ...rest } = (await getDoc(doc(admin, 'users/me/meta/calendar'))).data()!
    expect(rest).toEqual({})
    expect(await vault.unseal('calendar', text)).toEqual(plain)
    // sealed once: another run leaves it as it is
    await sealOldRecords('me', vault)
    expect((await getDoc(doc(admin, 'users/me/meta/calendar'))).data()).toEqual({ text })
  })

  it('seals the calendar settings', async () => {
    const vault = await newVault()
    const plain = { enabled: true, syncedKey: 'Петрик' }
    await setDoc(doc(admin, 'users/me/meta/calendar'), plain)
    const seen: unknown[] = []
    const stop = calendarAccess('me', vault).watch((s) => seen.push(s))
    await vi.waitFor(async () => expect(Object.keys((await getDoc(doc(admin, 'users/me/meta/calendar'))).data()!)).toEqual(['text']), 10_000)
    await vi.waitFor(() => expect(seen.length).toBeGreaterThan(1), 10_000)
    expect(seen.at(-1)).toEqual(plain)
    stop()
  })

  it('seals what an old version adds to sealed calendar settings', async () => {
    const vault = await newVault()
    const ref = doc(admin, 'users/me/meta/calendar')
    const leave = async () => setDoc(ref, { text: await vault.seal('calendar', { enabled: true, calendarId: 'c' }), enabled: true, syncedKey: 'Петрик' })
    const sealedAgain = async () => {
      const stored = (await getDoc(ref)).data()!
      expect(Object.keys(stored)).toEqual(['text'])
      expect(await vault.unseal('calendar', stored.text)).toEqual({ enabled: true, calendarId: 'c', syncedKey: 'Петрик' })
    }
    await access.claim(vault)
    await leave()
    await sealOldRecords('me', vault)
    await sealedAgain()
    await leave()
    const stop = calendarAccess('me', vault).watch(() => {})
    await vi.waitFor(sealedAgain, 10_000)
    stop()
  })

  it('starts over, and tells the other devices', async () => {
    const vault = await newVault()
    await access.claim(vault)
    await sealOldRecords('me', vault)
    const changed = vi.fn()
    const stop = watchKeyChange('me', vault.keyId, changed)
    await new Promise((r) => setTimeout(r, 500))
    expect(changed).not.toHaveBeenCalled()
    await expect(access.startOver('another')).rejects.toThrow()
    await access.startOver(vault.keyId)
    await vi.waitFor(() => expect(changed).toHaveBeenCalled(), 10_000)
    expect((await getDocs(collection(admin, 'users/me/records'))).size).toBe(0)
    expect(await access.currentKeyId()).toBeNull()
    stop()
  })
})
