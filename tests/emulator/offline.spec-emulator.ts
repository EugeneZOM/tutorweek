import { disableNetwork, doc, enableNetwork, setDoc, type Firestore } from 'firebase/firestore'
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest'
import { onDataError } from '../../src/data/errors'
import { keyAccess, sealedRecords, watchKeyChange } from '../../src/data/firebase'
import { closeAll, dbOf, wipe } from './emulator'

// apart from the other tests: nothing may be left in this connection's cache
const net = vi.hoisted(() => ({ db: undefined as Firestore | undefined }))
vi.mock('../../src/data/config', () => ({ config: { projectId: 'demo-tutorweek', apiKey: 'fake' } }))
vi.mock('firebase/firestore', async (original) => {
  const real = await original<typeof import('firebase/firestore')>()
  const { toEmulator } = await import('./emulator')
  return {
    ...real,
    persistentMultipleTabManager: () => undefined,
    // keeps what it has seen, as the copy in the browser does
    persistentLocalCache: () => real.memoryLocalCache({ garbageCollector: real.memoryLruGarbageCollector() }),
    initializeFirestore: (...args: Parameters<typeof real.initializeFirestore>) => (net.db = toEmulator(real.initializeFirestore(...args), 'me')),
  }
})

const errors: string[] = []
const off = onDataError((e) => errors.push(e))
let stop = () => {}
let seen: number[]
const watch = () => {
  seen = []
  stop = sealedRecords('me', 'k').watch((r) => seen.push(r.length))
}
beforeEach(async () => {
  await wipe()
  errors.length = 0
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => stop())
afterAll(async () => {
  off()
  await closeAll()
})

// first: what the other test adds stays in the cache
it('does not take a missing connection for an empty account', async () => {
  await setDoc(doc(dbOf('owner'), 'users/me/records/a'), { text: 'x' })
  await keyAccess('me').currentKeyId() // opens the app's connection
  await disableNetwork(net.db!)
  watch()
  await vi.waitFor(() => expect(errors).toEqual(['load']), 8000)
  expect(seen).toEqual([])
  await enableNetwork(net.db!)
  await vi.waitFor(() => expect(seen).toEqual([1]), 10_000)
})

it('shows an account that is really empty, and what is added to it', async () => {
  watch()
  await vi.waitFor(() => expect(seen.at(-1)).toBe(0), 10_000)
  seen.length = 0
  await setDoc(doc(dbOf('owner'), 'users/me/meta/vault'), { keyId: 'k' })
  await sealedRecords('me', 'k').exchange(['a'], async (found) => {
    expect([...found]).toEqual([['a', null]])
    return new Map([['a', 'x']])
  })
  await vi.waitFor(() => expect(seen).toEqual([1]), 10_000)
  // the server confirming the change is no news
  await new Promise((r) => setTimeout(r, 500))
  expect(seen).toEqual([1])
  expect(errors).toEqual([])
})

it('opens a really empty account again without calling it a failure', async () => {
  watch()
  await vi.waitFor(() => expect(seen.at(-1)).toBe(0), 10_000)
  stop()
  // now the cache answers first, and the server only confirms it
  watch()
  await vi.waitFor(() => expect(seen).toEqual([0]), 3000)
  await new Promise((r) => setTimeout(r, 4500))
  expect(errors).toEqual([])
})

it('notices a key that was replaced before the app was opened', async () => {
  await setDoc(doc(dbOf('owner'), 'users/me/meta/vault'), { keyId: 'new' })
  const replaced = vi.fn()
  stop = watchKeyChange('me', 'old', replaced)
  await vi.waitFor(() => expect(replaced).toHaveBeenCalled(), 10_000)
  stop()
  // the next start finds the new key id in the cache already
  replaced.mockClear()
  stop = watchKeyChange('me', 'old', replaced)
  await vi.waitFor(() => expect(replaced).toHaveBeenCalled(), 5000)
  stop()
  const same = vi.fn()
  stop = watchKeyChange('me', 'new', same)
  await new Promise((r) => setTimeout(r, 1000))
  expect(same).not.toHaveBeenCalled()
})
