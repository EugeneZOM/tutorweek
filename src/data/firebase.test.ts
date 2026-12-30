import { beforeEach, describe, expect, it, vi } from 'vitest'
import { dropLeftOfflineCopy, keyAccess, sealOldRecords } from './firebase'
import { Vault, newCode } from './vault'

/** Firestore in memory: path → fields. Transactions apply all their writes or none. */
const fake = vi.hoisted(() => ({ docs: new Map<string, Record<string, unknown>>(), failAt: Infinity, commits: 0, tabs: 1, cleared: 0 }))

vi.mock('firebase/app', () => ({ initializeApp: () => ({}) }))
vi.mock('firebase/auth', () => ({}))
vi.mock('firebase/firestore', () => {
  type Ref = { path: string; id: string }
  const at = (...parts: string[]): Ref => ({ path: parts.join('/'), id: parts.at(-1)! })
  const snap = (ref: Ref) => ({ ref, id: ref.id, exists: () => fake.docs.has(ref.path), data: () => fake.docs.get(ref.path) })
  const commit = (writes: (() => void)[]) => {
    if (++fake.commits >= fake.failAt) throw new Error('offline')
    if (writes.length > 500) throw new Error('too many writes')
    for (const w of writes) w()
  }
  return {
    initializeFirestore: () => ({}),
    persistentLocalCache: () => ({}),
    persistentMultipleTabManager: () => ({}),
    waitForPendingWrites: async () => {},
    terminate: async () => {},
    clearIndexedDbPersistence: async () => void fake.cleared++,
    collection: (_: unknown, ...parts: string[]) => at(...parts),
    doc: (base: Partial<Ref>, ...parts: string[]) => (base.path ? at(base.path, ...parts) : at(...parts)),
    getDocFromServer: async (ref: Ref) => snap(ref),
    getDocsFromServer: async (col: Ref) => ({
      docs: [...fake.docs.keys()].filter((p) => p.startsWith(`${col.path}/`)).map((p) => snap(at(...p.split('/')))),
    }),
    setDoc: async (ref: Ref, data: Record<string, unknown>) => void fake.docs.set(ref.path, data),
    runTransaction: async (_: unknown, run: (tx: unknown) => Promise<unknown>) => {
      const writes: (() => void)[] = []
      const result = await run({
        get: async (ref: Ref) => {
          if (writes.length > 0) throw new Error('reads must come before writes')
          return snap(ref)
        },
        set: (ref: Ref, data: Record<string, unknown>) => writes.push(() => fake.docs.set(ref.path, data)),
        delete: (ref: Ref) => writes.push(() => fake.docs.delete(ref.path)),
      })
      commit(writes)
      return result
    },
    writeBatch: () => {
      const writes: (() => void)[] = []
      return { delete: (ref: Ref) => writes.push(() => fake.docs.delete(ref.path)), commit: async () => commit(writes) }
    },
  }
})

const newVault = async () => (await Vault.open(await newCode()))!
const plainPaths = () => [...fake.docs.keys()].filter((p) => !/^users\/u1\/(records|meta)\//.test(p))
async function opened(vault: Vault) {
  const sealed = [...fake.docs].filter(([p]) => p.startsWith('users/u1/records/'))
  return Promise.all(sealed.map(([p, d]) => vault.unseal(p.split('/').at(-1)!, d.text as string))) as Promise<{ collection: string; doc: Record<string, unknown> }[]>
}

const items = new Map<string, string>()
beforeEach(() => {
  items.clear()
  fake.tabs = 1
  fake.cleared = 0
  vi.stubGlobal('localStorage', { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => items.set(k, v), removeItem: (k: string) => items.delete(k) })
  vi.stubGlobal('navigator', {
    onLine: true,
    locks: { request: async () => {}, query: async () => ({ held: Array.from({ length: fake.tabs }, () => ({ name: 'tutorweek:open' })) }) },
  })
  fake.docs.clear()
  fake.failAt = Infinity
  fake.commits = 0
  fake.docs.set('users/u1/students/st1', { name: 'Petro', demo: true })
  for (let i = 0; i < 250; i++) fake.docs.set(`users/u1/lessons/l${i}`, { studentId: 'st1', price: i })
  fake.docs.set('users/other/students/x', { name: 'Not mine' })
})

describe('sealing records from before encryption', () => {
  it('moves every record and leaves no plain copy', async () => {
    const vault = await newVault()
    expect(await keyAccess('u1').claim(vault)).toBe(vault.keyId)
    await keyAccess('u1').sealOldRecords(vault)
    expect(plainPaths()).toEqual(['users/other/students/x'])
    const all = await opened(vault)
    expect(all).toHaveLength(251)
    expect(all).toContainEqual({ collection: 'students', doc: { id: 'st1', name: 'Petro', demo: true } })
    expect(all).toContainEqual({ collection: 'lessons', doc: { id: 'l249', studentId: 'st1', price: 249 } })
    expect(fake.docs.get('users/u1/meta/vault')).toEqual({ keyId: vault.keyId, moved: true })
  })

  it('loses nothing when interrupted and finishes on the next try', async () => {
    const vault = await newVault()
    await keyAccess('u1').claim(vault)
    fake.failAt = fake.commits + 3
    await expect(sealOldRecords('u1', vault)).rejects.toThrow('offline')
    expect((await opened(vault)).length + plainPaths().length - 1).toBe(251)
    expect(fake.docs.get('users/u1/meta/vault')).not.toHaveProperty('moved')
    fake.failAt = Infinity
    await sealOldRecords('u1', vault)
    expect(await opened(vault)).toHaveLength(251)
  })

  it('takes over later changes of an old version, but not its demo data', async () => {
    const vault = await newVault()
    await keyAccess('u1').claim(vault)
    await sealOldRecords('u1', vault)
    fake.docs.set('users/u1/lessons/l1', { studentId: 'st1', price: 999 })
    fake.docs.set('users/u1/students/demo', { name: 'Demo', demo: true })
    await sealOldRecords('u1', vault)
    const all = await opened(vault)
    expect(all).toHaveLength(251)
    expect(all.find((r) => r.doc.id === 'l1')?.doc.price).toBe(999)
    expect(plainPaths()).toEqual(['users/other/students/x'])
  })

  it('touches nothing with a key that is not the account’s', async () => {
    const [first, second] = [await newVault(), await newVault()]
    await keyAccess('u1').claim(first)
    expect(await keyAccess('u1').claim(second)).toBe(first.keyId)
    await expect(sealOldRecords('u1', second)).rejects.toThrow()
    expect(plainPaths()).toHaveLength(252)
  })

  it('clears the offline copy, but never under another open tab', async () => {
    const vault = await newVault()
    await keyAccess('u1').claim(vault)
    fake.tabs = 2
    await keyAccess('u1').sealOldRecords(vault)
    await dropLeftOfflineCopy()
    expect(fake.cleared).toBe(0)
    fake.tabs = 1
    await dropLeftOfflineCopy()
    await dropLeftOfflineCopy()
    expect(fake.cleared).toBe(1)
  })

  it('starts over with nothing left of the sealed data', async () => {
    const vault = await newVault()
    await keyAccess('u1').claim(vault)
    await sealOldRecords('u1', vault)
    await keyAccess('u1').startOver()
    expect([...fake.docs.keys()]).toEqual(['users/other/students/x'])
  })
})
