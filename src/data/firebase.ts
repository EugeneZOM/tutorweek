import { initializeApp, type FirebaseApp } from 'firebase/app'
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth'
import {
  clearIndexedDbPersistence,
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  initializeFirestore,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  runTransaction,
  setDoc,
  terminate,
  waitForPendingWrites,
  writeBatch,
  type DocumentReference,
  type Firestore,
} from 'firebase/firestore'
import { today } from '../domain/dates'
import { config } from './config'
import { deviceKey, forgetDeviceKey } from './deviceKey'
import { DRIVE_SCOPE, DriveError, findKeyOnDrive, saveKeyToDrive } from './driveKey'
import { sealRecord, type SealedRecords } from './encryptedStore'
import { reportDataError } from './errors'
import { CALENDAR_SCOPE, type CalendarAccess, type CalendarSettings } from './googleCalendar'
import type { KeyAccess } from './keyAccess'
import { startSpareKeyReminder } from './spareKey'
import { COLLECTIONS, clean, type Doc } from './store'
import { Vault } from './vault'

let app: FirebaseApp | undefined
let db: Firestore | undefined

function getApp() {
  app ??= initializeApp(config)
  if (!db) {
    markTabOpen()
    db = initializeFirestore(app, {
      // offline-first: data is cached in IndexedDB and synced when online
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      ignoreUndefinedProperties: true,
    })
  }
  return { app, db }
}

const TAB_LOCK = 'tutorweek:open'
let tabMarked = false

/** Held for as long as the tab lives, so that tabs can count each other. */
function markTabOpen() {
  if (tabMarked || typeof navigator === 'undefined' || !navigator.locks) return
  tabMarked = true
  navigator.locks.request(TAB_LOCK, { mode: 'shared' }, () => new Promise(() => {})).catch(() => {})
}

async function isOnlyTab() {
  if (!navigator.locks) return false
  const { held = [] } = await navigator.locks.query()
  return held.filter((l) => l.name === TAB_LOCK).length <= 1
}

export function watchUser(cb: (user: User | null) => void) {
  return onAuthStateChanged(getAuth(getApp().app), cb)
}

export async function signIn() {
  const auth = getAuth(getApp().app)
  const provider = new GoogleAuthProvider()
  // asked for together with signing in: a new device needs the key right away
  provider.addScope(DRIVE_SCOPE)
  try {
    const result = await signInWithPopup(auth, provider)
    keepDriveToken(result.user.uid, GoogleAuthProvider.credentialFromResult(result)?.accessToken)
  } catch (e) {
    // popups are unreliable in iOS home-screen apps — fall back to redirect
    const code = (e as { code?: string }).code
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider)
    } else {
      throw e
    }
  }
}

export function signOutUser() {
  forgetToken()
  drive = null
  const auth = getAuth(getApp().app)
  if (auth.currentUser) forgetDeviceKey(auth.currentUser.uid)
  return signOut(auth)
}

const TOKEN_KEY = 'tutorweek:calendar-token'

function forgetToken() {
  try {
    localStorage.removeItem(TOKEN_KEY)
  } catch {
    // nothing was stored
  }
}

/** Google Calendar access and settings of the signed-in user. */
export function calendarAccess(uid: string, vault: Vault): CalendarAccess {
  const ref = () => doc(getApp().db, 'users', uid, 'meta', 'calendar')
  // sealed like the records: the key of the last sync lists the events with the students' names
  let saving: Promise<void> = Promise.resolve()
  const save = (s: CalendarSettings) => {
    saving = saving
      .then(async () => {
        const text = await vault.seal(CALENDAR_NAME, clean(s))
        void setDoc(ref(), { text }).catch((e) => reportDataError('save', e))
      })
      .catch((e) => reportDataError('save', e))
  }
  // Google gives the browser a token for about an hour and nothing to renew it with;
  // it is kept until then so that reopening the app can sync without a window
  const cached = () => {
    try {
      const t = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null') as { uid: string; token: string; until: number } | null
      return t && t.uid === uid && Date.now() < t.until ? t.token : undefined
    } catch {
      return undefined
    }
  }
  return {
    hasToken: () => !!cached(),
    forgetToken,
    async getToken() {
      const kept = cached()
      if (kept) return kept
      const user = getAuth(getApp().app).currentUser!
      const provider = new GoogleAuthProvider()
      provider.addScope(CALENDAR_SCOPE)
      provider.setCustomParameters({ login_hint: user.email ?? '' })
      const result = await reauthenticateWithPopup(user, provider)
      const token = GoogleAuthProvider.credentialFromResult(result)?.accessToken
      if (!token) throw new Error('No calendar access')
      try {
        localStorage.setItem(TOKEN_KEY, JSON.stringify({ uid, token, until: Date.now() + 50 * 60_000 }))
      } catch {
        // private mode: the next sync will ask Google again
      }
      return token
    },
    watch(cb) {
      let latest = 0
      const stop = onSnapshot(
        ref(),
        (snap) => {
          const turn = ++latest
          const stored = snap.data() as { text: string } | CalendarSettings | undefined
          const sealed = stored && 'text' in stored
          // settings from before encryption; the cached copy may be older than what is on the server
          if (stored && !sealed && !snap.metadata.fromCache) save(stored)
          const opened = sealed ? (vault.unseal(CALENDAR_NAME, stored.text) as Promise<CalendarSettings>) : Promise.resolve(stored)
          opened.then(
            (s) => turn === latest && cb(s ?? { enabled: false }),
            (e) => reportDataError('calendar', e),
          )
        },
        (e) => reportDataError('calendar', e),
      )
      return () => {
        latest = Infinity
        stop()
      }
    },
    save,
  }
}

const CALENDAR_NAME = 'calendar'

// ---------- the key ----------

/** Access to Drive, kept only while the app is open. */
let drive: { uid: string; token: string; until: number } | null = null

function keepDriveToken(uid: string, token?: string) {
  if (token) drive = { uid, token, until: Date.now() + 50 * 60_000 }
}

const driveToken = (uid: string) => (drive && drive.uid === uid && Date.now() < drive.until ? drive.token : undefined)

async function withDrive<T>(uid: string, run: (token: string) => Promise<T>): Promise<T> {
  let token = driveToken(uid)
  if (!token) {
    const user = getAuth(getApp().app).currentUser!
    const provider = new GoogleAuthProvider()
    provider.addScope(DRIVE_SCOPE)
    provider.setCustomParameters({ login_hint: user.email ?? '' })
    const result = await reauthenticateWithPopup(user, provider)
    token = GoogleAuthProvider.credentialFromResult(result)?.accessToken
    if (!token) throw new Error('No Drive access')
    keepDriveToken(uid, token)
  }
  try {
    return await run(token)
  } catch (e) {
    // expired, or the user left the Drive box unticked: ask again next time
    if (e instanceof DriveError && (e.status === 401 || e.status === 403)) drive = null
    throw e
  }
}

interface VaultMeta {
  keyId: string
  /** all records from before encryption have been sealed */
  moved?: boolean
}

const vaultRef = (uid: string) => doc(getApp().db, 'users', uid, 'meta', 'vault')
const sealedCol = (uid: string) => collection(getApp().db, 'users', uid, 'records')

/** Firestore takes up to 500 writes at a time; sealing one old record takes two. */
const CHUNK = 100
const chunks = <T>(list: T[]) => Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, i) => list.slice(i * CHUNK, (i + 1) * CHUNK))

/**
 * Moves plain records of users/{uid}/{collection} into sealed ones. Each record is sealed and its plain copy deleted
 * in one transaction, so stopping halfway loses nothing and a plain record found later is always a newer change
 * made by an old version of the app.
 */
export async function sealOldRecords(uid: string, vault: Vault) {
  const { db } = getApp()
  const meta = (await getDocFromServer(vaultRef(uid))).data() as VaultMeta | undefined
  if (meta?.keyId !== vault.keyId) throw new Error('Not the key of this account')
  for (const name of COLLECTIONS) {
    const found = await getDocsFromServer(collection(db, 'users', uid, name))
    for (const refs of chunks<DocumentReference>(found.docs.map((d) => d.ref))) {
      await runTransaction(db, async (tx) => {
        const now = (await tx.get(vaultRef(uid))).data() as VaultMeta | undefined
        if (now?.keyId !== vault.keyId) throw new Error('The key has changed')
        const plain = (await Promise.all(refs.map((ref) => tx.get(ref)))).filter((d) => d.exists())
        for (const d of plain) {
          const record = { ...d.data(), id: d.id } as Doc & { demo?: boolean }
          // an old version sees an empty app and may offer demo data: it must not mix with real students
          if (!(meta.moved && record.demo)) {
            const sealed = await sealRecord(vault, name, record)
            await vault.unseal(sealed.name, sealed.text) // throws rather than lose the plain copy
            tx.set(doc(sealedCol(uid), sealed.name), { text: sealed.text })
          }
          tx.delete(d.ref)
        }
      })
    }
  }
  if (!meta.moved) await setDoc(vaultRef(uid), { keyId: vault.keyId, moved: true } satisfies VaultMeta)
}

const PLAIN_COPY_KEY = 'tutorweek:plain-copy'

function setPlainCopyLeft(left: boolean) {
  try {
    if (left) localStorage.setItem(PLAIN_COPY_KEY, '1')
    else localStorage.removeItem(PLAIN_COPY_KEY)
  } catch {
    // private mode: nothing outlives the tab anyway
  }
}

/** Changes made offline must reach the server before anything relies on what is there. */
async function pendingWritesSent() {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Offline changes were not sent')), 20_000)
  })
  try {
    await Promise.race([waitForPendingWrites(getApp().db), timeout])
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Firestore's offline copy still holds the records as they were before encryption.
 * Call only with no listeners and no unsent changes. Clearing it under another open tab would silently
 * break saving there, so then it waits for the next start.
 */
async function dropOfflineCopy() {
  setPlainCopyLeft(true)
  try {
    if (!(await isOnlyTab())) return
    const old = getApp().db
    db = undefined
    await terminate(old)
    await clearIndexedDbPersistence(old)
    setPlainCopyLeft(false)
  } catch (e) {
    console.warn(e)
  }
}

let dropping: Promise<void> | undefined

/** Finishes what `dropOfflineCopy` had to put off. Call before anything listens to Firestore. */
export function dropLeftOfflineCopy() {
  // once at a time: a second run would open Firestore while the first one clears it
  dropping ??= dropLeft().finally(() => (dropping = undefined))
  return dropping
}

async function dropLeft() {
  try {
    if (!localStorage.getItem(PLAIN_COPY_KEY) || !navigator.onLine || !(await isOnlyTab())) return
    // reaching the server first: a poor connection must not hold up opening the app
    let timer: ReturnType<typeof setTimeout> | undefined
    const sent = await Promise.race([
      waitForPendingWrites(getApp().db).then(() => true),
      new Promise<false>((resolve) => (timer = setTimeout(() => resolve(false), 3000))),
    ])
    clearTimeout(timer)
    if (sent) await dropOfflineCopy()
  } catch (e) {
    console.warn(e)
  }
}

export function keyAccess(uid: string): KeyAccess {
  return {
    async currentKeyId() {
      return ((await getDocFromServer(vaultRef(uid))).data() as VaultMeta | undefined)?.keyId ?? null
    },
    async findOnDevice() {
      const code = deviceKey(uid)
      return code ? Vault.open(code) : null
    },
    hasDrive: () => !!driveToken(uid),
    findOnDrive: (keyId) => withDrive(uid, (token) => findKeyOnDrive(token, keyId)),
    saveToDrive: (vault) => withDrive(uid, (token) => saveKeyToDrive(token, vault)),
    claim: (vault) =>
      runTransaction(getApp().db, async (tx) => {
        const taken = (await tx.get(vaultRef(uid))).data() as VaultMeta | undefined
        if (taken) return taken.keyId
        tx.set(vaultRef(uid), { keyId: vault.keyId } satisfies VaultMeta)
        return vault.keyId
      }),
    remindOfCode: () => startSpareKeyReminder(uid, today()),
    async sealOldRecords(vault) {
      // changes made offline before the update would be missed otherwise
      await pendingWritesSent()
      await sealOldRecords(uid, vault)
      await dropOfflineCopy()
    },
    async startOver() {
      const { db } = getApp()
      const sealed = await getDocsFromServer(sealedCol(uid))
      for (const docs of chunks(sealed.docs)) {
        const batch = writeBatch(db)
        for (const d of docs) batch.delete(d.ref)
        await batch.commit()
      }
      // last: until then the account still knows that its data is sealed
      const batch = writeBatch(db)
      batch.delete(doc(db, 'users', uid, 'meta', 'calendar'))
      batch.delete(vaultRef(uid))
      await batch.commit()
    },
  }
}

/** Calls back once the account's data turns out to be sealed with another key (started over on another device). */
export function watchKeyChange(uid: string, keyId: string, onChange: () => void) {
  return onSnapshot(
    vaultRef(uid),
    (snap) => {
      if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return
      if ((snap.data() as VaultMeta | undefined)?.keyId !== keyId) onChange()
    },
    (e) => console.error(e),
  )
}

/** users/{uid}/records/{name} */
export function sealedRecords(uid: string): SealedRecords {
  return {
    watch: (cb) =>
      onSnapshot(
        sealedCol(uid),
        (snap) => cb(snap.docs.map((d) => ({ name: d.id, text: (d.data() as { text: string }).text }))),
        (e) => reportDataError('load', e),
      ),
    // not awaited on purpose: offline writes resolve only after reaching the server
    set: ({ name, text }) => void setDoc(doc(sealedCol(uid), name), { text }).catch((e) => reportDataError('save', e)),
    remove: (name) => void deleteDoc(doc(sealedCol(uid), name)).catch((e) => reportDataError('save', e)),
  }
}
