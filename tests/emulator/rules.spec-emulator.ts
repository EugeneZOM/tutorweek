import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { closeAll, dbOf, wipe } from './emulator'

let me: Firestore, stranger: Firestore, guest: Firestore, admin: Firestore
beforeAll(() => {
  me = dbOf('me')
  stranger = dbOf('stranger')
  guest = dbOf()
  admin = dbOf('owner')
})
beforeEach(wipe)
afterAll(closeAll)

const denied = (p: Promise<unknown>) => expect(p).rejects.toMatchObject({ code: 'permission-denied' })
const PATHS = ['users/me/records/r1', 'users/me/meta/vault', 'users/me/meta/calendar', 'users/me/students/s1']

describe('access rules', () => {
  it('keep everyone else out', async () => {
    for (const path of PATHS) await setDoc(doc(admin, path), { text: 'x', keyId: 'k' })
    for (const db of [stranger, guest]) {
      for (const path of PATHS) {
        await denied(getDoc(doc(db, path)))
        await denied(setDoc(doc(db, path), { text: 'x', keyId: 'k' }))
        await denied(deleteDoc(doc(db, path)))
      }
      await denied(getDocs(collection(db, 'users/me/records')))
    }
  })

  it('let the owner read, list and delete', async () => {
    for (const path of PATHS) await setDoc(doc(admin, path), { text: 'x', keyId: 'k' })
    expect((await getDocs(collection(me, 'users/me/records'))).size).toBe(1)
    for (const path of PATHS) {
      expect((await getDoc(doc(me, path))).exists()).toBe(true)
      await deleteDoc(doc(me, path))
    }
  })

  it('take nothing but sealed text into records', async () => {
    const ref = doc(me, 'users/me/records/r1')
    await setDoc(ref, { text: 'sealed' })
    await setDoc(ref, { text: 'sealed again' })
    await denied(setDoc(ref, { name: 'Petro' }))
    await denied(setDoc(ref, { text: 'sealed', name: 'Petro' }))
    await denied(setDoc(ref, { text: { name: 'Petro' } }))
    await denied(setDoc(doc(me, 'users/me/records/r2'), { name: 'Petro' }))
  })

  it('do not let the key be replaced', async () => {
    const ref = doc(me, 'users/me/meta/vault')
    await denied(setDoc(ref, { moved: true }))
    await setDoc(ref, { keyId: 'k1' })
    await setDoc(ref, { keyId: 'k1', moved: true })
    await denied(setDoc(ref, { keyId: 'k2' }))
    await deleteDoc(ref)
    await setDoc(ref, { keyId: 'k2' })
  })

  it('still accept old versions of the app and the calendar settings', async () => {
    await setDoc(doc(me, 'users/me/lessons/l1'), { price: 1 })
    await setDoc(doc(me, 'users/me/meta/calendar'), { enabled: true })
  })
})
