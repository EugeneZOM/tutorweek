import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { collection, doc, getDocs, setDoc, writeBatch, type Firestore } from 'firebase/firestore'
import { getApp } from 'firebase/app'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { accountDeletion, keyAccess, sealOldRecords } from '../../src/data/firebase'
import { COLLECTIONS } from '../../src/data/store'
import { Vault, newCode } from '../../src/data/vault'
import { PROJECT, closeAll, dbOf, wipe } from './emulator'

// the app's own code against real access rules and real accounts; only Google's window and Drive are made up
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
const net = vi.hoisted(() => ({ down: false }))
vi.mock('firebase/auth', async (original) => {
  const real = await original<typeof import('firebase/auth')>()
  class GoogleAuthProvider {
    static credentialFromResult = () => ({ accessToken: 'drive' })
    addScope() {}
    setCustomParameters() {}
  }
  const deleteUser: typeof real.deleteUser = (user) => (net.down ? Promise.reject(new Error('offline')) : real.deleteUser(user))
  return { ...real, GoogleAuthProvider, reauthenticateWithPopup: async () => {}, deleteUser }
})

const AUTH = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`
const admin = async (path: string, body: object) => {
  const res = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts${path}`, {
    method: 'POST',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}
const accounts = async () => ((await admin(':query', {})).userInfo ?? []).map((u: { localId: string }) => u.localId).sort()

let owner: Firestore
let keys: string[]
beforeAll(async () => {
  owner = dbOf('owner')
  await keyAccess('me').currentKeyId() // opens the app
  connectAuthEmulator(getAuth(getApp()), AUTH, { disableWarnings: true })
  const real = globalThis.fetch
  vi.stubGlobal('fetch', async (url: string | URL | Request, init?: RequestInit) => {
    if (!String(url).startsWith('https://www.googleapis.com/drive/')) return real(url, init)
    if (init?.method !== 'DELETE') return Response.json({ files: keys.map((id) => ({ id })) })
    keys = keys.filter((k) => !String(url).endsWith(`/${k}`))
    return new Response(null, { status: 204 })
  })
})
beforeEach(async () => {
  await wipe()
  await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' })
  for (const uid of ['me', 'other']) await admin('', { localId: uid, email: `${uid}@example.com`, password: 'emulator-only' })
  await signInWithEmailAndPassword(getAuth(getApp()), 'me@example.com', 'emulator-only')
  keys = ['k1', 'k2']

  const batch = writeBatch(owner)
  for (let i = 0; i < 250; i++) batch.set(doc(owner, `users/me/lessons/l${i}`), { studentId: 'st1', price: i })
  batch.set(doc(owner, 'users/other/students/x'), { name: 'Not mine' })
  batch.set(doc(owner, 'users/other/meta/vault'), { keyId: 'k' })
  await batch.commit()
  const vault = (await Vault.open(await newCode()))!
  await keyAccess('me').claim(vault)
  await sealOldRecords('me', vault)
  await setDoc(doc(owner, 'users/me/meta/calendar'), { text: 'sealed' })
  for (const c of COLLECTIONS) await setDoc(doc(owner, `users/me/${c}/late`), { name: 'from an old version' })
})
afterAll(closeAll)

const left = async (uid: string) =>
  (await Promise.all([...COLLECTIONS, 'records', 'meta'].map((c) => getDocs(collection(owner, `users/${uid}/${c}`))))).reduce((n, s) => n + s.size, 0)

describe('deleting the account on real Firestore and Auth', () => {
  it('leaves nothing of this account and does not touch another one', async () => {
    expect(await left('me')).toBe(250 + 2 + COLLECTIONS.length)
    const deletion = accountDeletion('me')
    await deletion.confirm(true)
    await deletion.run(true)
    expect(await left('me')).toBe(0)
    expect(await left('other')).toBe(2)
    expect(keys).toEqual([])
    expect(await accounts()).toEqual(['other'])
    expect(getAuth(getApp()).currentUser).toBeNull()
  })

  it('finishes what was interrupted before the account was deleted', async () => {
    const deletion = accountDeletion('me')
    await deletion.confirm(true)
    net.down = true
    await expect(deletion.run(true)).rejects.toThrow('offline')
    net.down = false
    expect(await left('me')).toBe(0)
    expect(keys).toEqual([])
    expect(await accounts()).toEqual(['me', 'other'])
    await deletion.confirm(true)
    await deletion.run(true)
    expect(await accounts()).toEqual(['other'])
  })
})
