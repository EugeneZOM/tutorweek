import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deletionProblem } from './accountDeletion'
import { accountDeletion, dropLeftOfflineCopy, dropSignedOutCopy, hasUnsentChanges, keyAccess, sealOldRecords, sealedRecords, watchUser } from './firebase'
import { isSealingUnfinished, saveDeviceKey } from './deviceKey'
import { Vault, newCode } from './vault'

/** Firestore in memory: path → fields. Transactions apply all their writes or none. */
const fake = vi.hoisted(() => ({ docs: new Map<string, Record<string, unknown>>(), failAt: Infinity, commits: 0, tabs: 1, cleared: 0, copy: 'sent', pending: false, later: new Set<string>(), unreachable: false }))

vi.mock('./config', () => ({ config: { projectId: 'p' } }))
vi.mock('./offlineCopy', () => ({ offlineCopy: async () => fake.copy }))
vi.mock('./updateTimes', () => ({ updateTimes: async (_: unknown, paths: string[]) => new Map(paths.map((p) => [p, fake.later.has(p) ? '2' : '1'])) }))

vi.mock('firebase/app', () => ({ initializeApp: () => ({}) }))
/** Google's window and the signed-in user. */
const google = vi.hoisted(() => ({ windows: 0, token: 'drive' as string | null, blocked: false, user: null as { metadata: { lastSignInTime: string } } | null, redirected: false, deleteFails: null as string | null }))
vi.mock('firebase/auth', () => {
  const error = (code: string) => Object.assign(new Error(code), { code })
  class GoogleAuthProvider {
    static credentialFromResult = () => ({ accessToken: google.token })
    addScope() {}
    setCustomParameters() {}
  }
  return {
    GoogleAuthProvider,
    getAuth: () => ({ currentUser: google.user && { ...google.user, getIdToken: async () => 'id' } }),
    getRedirectResult: async () => (google.redirected ? { user: { uid: 'u9' } } : null),
    onAuthStateChanged: (_: unknown, cb: (u: unknown) => void) => {
      cb({ uid: 'u9' })
      return () => {}
    },
    reauthenticateWithPopup: async () => {
      if (google.blocked) throw error('auth/popup-blocked')
      google.windows++
    },
    deleteUser: async () => {
      if (google.deleteFails) throw error(google.deleteFails)
      google.user = null
    },
    signOut: async () => void (google.user = null),
  }
})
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
    initializeFirestore: () => ({ toJSON: () => ({ settings: {} }) }),
    persistentLocalCache: () => ({}),
    persistentMultipleTabManager: () => ({}),
    waitForPendingWrites: () => (fake.pending ? new Promise(() => {}) : Promise.resolve()),
    terminate: async () => {},
    clearIndexedDbPersistence: async () => void fake.cleared++,
    collection: (_: unknown, ...parts: string[]) => at(...parts),
    doc: (base: Partial<Ref>, ...parts: string[]) => (base.path ? at(base.path, ...parts) : at(...parts)),
    getDocFromServer: async (ref: Ref) => {
      if (fake.unreachable) throw new Error('unavailable')
      return snap(ref)
    },
    getDocsFromServer: async (col: Ref) => {
      const docs = [...fake.docs.keys()].filter((p) => p.startsWith(`${col.path}/`)).map((p) => snap(at(...p.split('/'))))
      return { docs, empty: docs.length === 0 }
    },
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
  Object.assign(fake, { cleared: 0, copy: 'sent', pending: false, later: new Set(), unreachable: false })
  google.user = { metadata: { lastSignInTime: '' } }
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

  it('keeps a change made here after the one of an old version', async () => {
    const vault = await newVault()
    await keyAccess('u1').claim(vault)
    await sealOldRecords('u1', vault)
    fake.docs.set('users/u1/lessons/l1', { studentId: 'st1', price: 999 })
    fake.docs.set('users/u1/lessons/l2', { studentId: 'st1', price: 999 })
    fake.later.add(`users/u1/records/${await vault.nameOf('lessons', 'l1')}`)
    fake.later.add('users/u1/lessons/l2')
    await sealOldRecords('u1', vault)
    const price = (id: string, all: Awaited<ReturnType<typeof opened>>) => all.find((r) => r.doc.id === id)?.doc.price
    const all = await opened(vault)
    expect([price('l1', all), price('l2', all)]).toEqual([1, 999])
    expect(plainPaths()).toEqual(['users/other/students/x'])
  })

  it('discards records only while the key is still the account’s', async () => {
    const [vault, old] = [await newVault(), await newVault()]
    await keyAccess('u1').claim(vault)
    fake.docs.set('users/u1/records/foreign', { text: 'x' })
    await expect(sealedRecords('u1', old.keyId).discard(['foreign'])).rejects.toThrow('key has changed')
    expect(fake.docs.has('users/u1/records/foreign')).toBe(true)
    await sealedRecords('u1', vault.keyId).discard(['foreign'])
    expect(fake.docs.has('users/u1/records/foreign')).toBe(false)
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
    await dropLeftOfflineCopy('u1')
    expect(fake.cleared).toBe(0)
    fake.tabs = 1
    await dropLeftOfflineCopy('u1')
    await dropLeftOfflineCopy('u1')
    expect(fake.cleared).toBe(1)
  })

  it('keeps the offline copy until the server answers', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    items.set('tutorweek:plain-copy', '1')
    fake.unreachable = true
    await dropLeftOfflineCopy('u1')
    expect(fake.cleared).toBe(0)
    fake.unreachable = false
    await dropLeftOfflineCopy('u1')
    expect(fake.cleared).toBe(1)
  })

  it('keeps the key on the device when sealing is interrupted, and knows that it is not finished', async () => {
    const vault = await newVault()
    await keyAccess('u1').claim(vault)
    fake.failAt = fake.commits + 2
    await expect(keyAccess('u1').sealOldRecords(vault)).rejects.toThrow('offline')
    expect((await keyAccess('u1').findOnDevice())?.keyId).toBe(vault.keyId)
    expect(isSealingUnfinished('u1')).toBe(true)
    fake.failAt = Infinity
    await keyAccess('u1').sealOldRecords(vault)
    saveDeviceKey('u1', vault.code)
    expect(isSealingUnfinished('u1')).toBe(false)
  })

  it('keeps the offline copy while someone’s changes wait in it', async () => {
    const vault = await newVault()
    await keyAccess('u1').claim(vault)
    fake.copy = 'unsent'
    await keyAccess('u1').sealOldRecords(vault)
    await dropSignedOutCopy()
    expect(fake.cleared).toBe(0)
    fake.copy = 'sent'
    await dropLeftOfflineCopy('u1')
    expect(fake.cleared).toBe(1)
  })

  it('clears any copy when nobody is signed in, but not under another tab', async () => {
    fake.tabs = 2
    await dropSignedOutCopy()
    expect(fake.cleared).toBe(0)
    fake.tabs = 1
    await dropSignedOutCopy()
    expect(fake.cleared).toBe(1)
    fake.copy = 'none'
    await dropSignedOutCopy()
    expect(fake.cleared).toBe(1)
  })

  it('notices changes that are not sent', async () => {
    expect(await hasUnsentChanges()).toBe(false)
    fake.pending = true
    vi.stubGlobal('navigator', { ...navigator, onLine: false })
    expect(await hasUnsentChanges()).toBe(true)
  })

  it('has access to Drive after signing in through a redirect', async () => {
    expect(keyAccess('u9').hasDrive()).toBe(false)
    google.redirected = true
    await new Promise<void>((resolve) => watchUser(() => resolve()))
    expect(keyAccess('u9').hasDrive()).toBe(true)
  })

  it('starts over with nothing left of the sealed data', async () => {
    const vault = await newVault()
    await keyAccess('u1').claim(vault)
    await sealOldRecords('u1', vault)
    // started over on another device a moment ago: its records stay
    await expect(keyAccess('u1').startOver('old')).rejects.toThrow('key has changed')
    expect(await opened(vault)).toHaveLength(251)
    await keyAccess('u1').startOver(vault.keyId)
    expect([...fake.docs.keys()]).toEqual(['users/other/students/x'])
  })
})

describe('deleting the account', () => {
  const OLD = 'Thu, 01 Jan 2026 00:00:00 GMT'
  /** ids of the keys on Drive */
  let keys: string[]
  let driveStatus: number
  let now = Date.parse('2026-12-30T12:00:00Z')

  beforeEach(async () => {
    // far from the previous test: its confirmation and access to Drive must not count
    now += 24 * 3600_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    Object.assign(google, { windows: 0, token: 'drive', blocked: false, deleteFails: null, user: { metadata: { lastSignInTime: OLD } } })
    keys = ['a', 'b']
    driveStatus = 200
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      if (driveStatus !== 200) return new Response('', { status: driveStatus })
      if (init.method === 'DELETE') {
        keys = keys.filter((k) => !url.endsWith(`/${k}`))
        return new Response(null, { status: 204 })
      }
      return Response.json({ files: keys.map((id) => ({ id })) })
    })
    const vault = await newVault()
    await keyAccess('u1').claim(vault)
    await sealOldRecords('u1', vault)
    fake.docs.set('users/u1/notes/old', { text: 'written by an old version' })
    fake.docs.set('users/u1/meta/calendar', { text: 'sealed' })
    for (const k of ['key:u1', 'spare-key:u1', 'calendar-token', 'last-backup:u1', 'theme', 'key:other']) items.set(`tutorweek:${k}`, 'x')
  })
  afterEach(() => vi.restoreAllMocks())

  const nothingLeft = () => {
    expect([...fake.docs.keys()]).toEqual(['users/other/students/x'])
    expect(keys).toEqual([])
    expect([...items.keys()].sort()).toEqual(['tutorweek:key:other', 'tutorweek:theme'])
    expect(google.user).toBeNull()
  }

  it('leaves nothing behind, with one Google window', async () => {
    const deletion = accountDeletion('u1')
    await deletion.confirm(true)
    await deletion.run(true)
    nothingLeft()
    expect(google.windows).toBe(1)
    expect(fake.cleared).toBe(1)
  })

  it('can be interrupted at any write and finished later', async () => {
    const deletion = accountDeletion('u1')
    const before = new Map(fake.docs)
    for (let step = 1; ; step++) {
      fake.docs.clear()
      for (const [k, v] of before) fake.docs.set(k, v)
      fake.failAt = fake.commits + step
      google.user ??= { metadata: { lastSignInTime: OLD } }
      await deletion.confirm(true)
      const done = await deletion.run(true).then(
        () => true,
        () => false,
      )
      if (done) {
        expect(step).toBeGreaterThan(4)
        break
      }
      // the key outlives the records, and the app knows what to continue
      expect(keys).toEqual(['a', 'b'])
      expect(items.has('tutorweek:key:u1')).toBe(true)
      expect(google.user).not.toBeNull()
      expect(accountDeletion('u1').isStarted()).toBe(true)
    }
    nothingLeft()
  })

  it('keeps the account until the key on Drive is dealt with', async () => {
    const deletion = accountDeletion('u1')
    await deletion.confirm(true)
    driveStatus = 403
    expect(deletionProblem(await deletion.run(true).catch((e) => e))).toBe('drive')
    expect(google.user).not.toBeNull()
    // allowed on the second try: Google is asked again
    driveStatus = 200
    await deletion.confirm(true)
    expect(google.windows).toBe(2)
    await deletion.run(true)
    nothingLeft()
  })

  it('goes on without Drive when the user says so', async () => {
    const deletion = accountDeletion('u1')
    await deletion.confirm(false)
    await deletion.run(false)
    expect(keys).toEqual(['a', 'b'])
    keys = []
    nothingLeft()
  })

  it('never opens a window while deleting', async () => {
    expect(deletionProblem(await accountDeletion('u1').run(true).catch((e) => e))).toBe('signIn')
    expect(google.windows).toBe(0)
  })

  it('asks to sign in again when Firebase wants it', async () => {
    const deletion = accountDeletion('u1')
    await deletion.confirm(true)
    google.deleteFails = 'auth/requires-recent-login'
    expect(deletionProblem(await deletion.run(true).catch((e) => e))).toBe('signIn')
    expect(deletion.isStarted()).toBe(true)
    google.deleteFails = null
    await deletion.confirm(true)
    expect(google.windows).toBe(2)
    await deletion.run(true)
    nothingLeft()
  })

  it('takes an account that is already gone for deleted', async () => {
    google.deleteFails = 'auth/user-token-expired'
    const deletion = accountDeletion('u1')
    await deletion.confirm(true)
    await deletion.run(true)
    nothingLeft()
  })

  it('works right after signing in where the browser opens no windows', async () => {
    google.blocked = true
    const deletion = accountDeletion('u1')
    expect(deletionProblem(await deletion.confirm(true).catch((e) => e))).toBe('window')
    google.user = { metadata: { lastSignInTime: new Date(now).toUTCString() } }
    expect(deletionProblem(await deletion.confirm(true).catch((e) => e))).toBe('drive')
    await deletion.confirm(false)
    await deletion.run(false)
    expect(google.user).toBeNull()
  })

  it('clears the offline copy later if another tab was open', async () => {
    fake.tabs = 2
    const deletion = accountDeletion('u1')
    await deletion.confirm(true)
    await deletion.run(true)
    expect(fake.cleared).toBe(0)
    fake.tabs = 1
    await dropSignedOutCopy()
    expect(fake.cleared).toBe(1)
  })
})
