import { initializeApp, type FirebaseApp } from 'firebase/app'
import {
  GoogleAuthProvider,
  deleteUser,
  getAuth,
  getRedirectResult,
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
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
  type Transaction,
} from 'firebase/firestore'
import { today } from '../domain/dates'
import type { CollectionName } from '../domain/types'
import { deletionProblem, type AccountDeletion } from './accountDeletion'
import { forgetBackupDate } from './backup'
import { config } from './config'
import { deviceKey, forgetDeviceKey, keepKeyForSealing } from './deviceKey'
import { DRIVE_SCOPE, DriveError, deleteKeysFromDrive, findKeyOnDrive, saveKeyToDrive } from './driveKey'
import { NotInUse, sealRecord, type SealedRecords } from './encryptedStore'
import { reportDataError } from './errors'
import { CALENDAR_SCOPE, type CalendarAccess, type CalendarSettings } from './googleCalendar'
import type { KeyAccess } from './keyAccess'
import { offlineCopy } from './offlineCopy'
import { clearOutbox, unsentCount } from './outbox'
import { startSpareKeyReminder, stopSpareKeyReminder } from './spareKey'
import { COLLECTIONS, clean, type Doc } from './store'
import { updateTimes } from './updateTimes'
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
  const auth = getAuth(getApp().app)
  let stop: (() => void) | undefined
  let stopped = false
  // back from Google's page: it brings access to Drive, which the key screen looks for at once
  void getRedirectResult(auth)
    .then(
      (result) => result && keepDriveToken(result.user.uid, GoogleAuthProvider.credentialFromResult(result)?.accessToken),
      (e) => console.warn(e),
    )
    .then(() => {
      if (!stopped) stop = onAuthStateChanged(auth, cb)
    })
  return () => {
    stopped = true
    stop?.()
  }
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

/** Whether changes made offline are still on their way; gives them a moment to get through. */
export async function hasUnsentChanges() {
  const uid = getAuth(getApp().app).currentUser?.uid
  const until = Date.now() + (navigator.onLine ? 5000 : 500)
  try {
    // the calendar settings still go through Firestore's own queue
    await pendingWritesSent(until - Date.now())
    // the store sends the records by itself
    while (uid && (await unsentCount(uid)) > 0) {
      if (Date.now() >= until) return true
      await new Promise((r) => setTimeout(r, 100))
    }
    return false
  } catch {
    return true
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
        // a sync that ends during the deletion must not leave settings behind
        if (isDeleting(uid)) return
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
          const stored = snap.data()
          const opened = stored ? openSettings(vault, stored) : Promise.resolve(undefined)
          opened.then(
            (s) => {
              // left by a version without encryption; the cached copy may be older than what is on the server
              if (s && !isSealed(stored!) && !snap.metadata.fromCache) save(s)
              if (turn === latest) cb(s ?? { enabled: false })
            },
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

const isSealed = (stored: DocumentData) => Object.keys(stored).join() === 'text'

/** A version without encryption writes its plain fields beside the sealed text: they are the later change. */
async function openSettings(vault: Vault, { text, ...plain }: DocumentData): Promise<CalendarSettings> {
  const opened = typeof text === 'string' ? (vault.unseal(CALENDAR_NAME, text) as Promise<CalendarSettings>) : undefined
  // settings are not worth stopping for if the plain ones can be used
  const sealed = await (Object.keys(plain).length > 0 ? opened?.catch(() => undefined) : opened)
  return clean({ enabled: false, ...sealed, ...plain })
}

// ---------- the key ----------

/** Access to Drive, kept only while the app is open. */
let drive: { uid: string; token: string; until: number } | null = null

function keepDriveToken(uid: string, token?: string) {
  if (token) drive = { uid, token, until: Date.now() + 50 * 60_000 }
}

const driveToken = (uid: string) => (drive && drive.uid === uid && Date.now() < drive.until ? drive.token : undefined)

/** Opens a Google window. Signs the user in anew as well, which deleting the account needs. */
async function askForDrive(uid: string) {
  const user = getAuth(getApp().app).currentUser!
  const provider = new GoogleAuthProvider()
  provider.addScope(DRIVE_SCOPE)
  provider.setCustomParameters({ login_hint: user.email ?? '' })
  const result = await reauthenticateWithPopup(user, provider)
  keepDriveToken(uid, GoogleAuthProvider.credentialFromResult(result)?.accessToken)
  return driveToken(uid)
}

async function withDrive<T>(uid: string, run: (token: string) => Promise<T>): Promise<T> {
  const token = driveToken(uid) ?? (await askForDrive(uid))
  if (!token) throw new Error('No Drive access')
  try {
    return await run(token)
  } catch (e) {
    // expired, or the user left the Drive box unticked: ask again next time
    if (e instanceof DriveError && e.noAccess) drive = null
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
 * in one transaction, so stopping halfway loses nothing. A plain record found after the move was written by an old
 * version of the app; if the same record has been changed here too, the later change stays.
 */
export async function sealOldRecords(uid: string, vault: Vault) {
  const { db } = getApp()
  const meta = (await getDocFromServer(vaultRef(uid))).data() as VaultMeta | undefined
  if (meta?.keyId !== vault.keyId) throw new Error('Not the key of this account')
  for (const name of COLLECTIONS) {
    const found = await getDocsFromServer(collection(db, 'users', uid, name))
    // they are in the offline copy from now on: it has to go when that is possible
    if (!found.empty) setPlainCopyLeft(true)
    for (const refs of chunks<DocumentReference>(found.docs.map((d) => d.ref))) {
      await runTransaction(db, async (tx) => {
        const now = (await tx.get(vaultRef(uid))).data() as VaultMeta | undefined
        if (now?.keyId !== vault.keyId) throw new Error('The key has changed')
        const plain = (await Promise.all(refs.map((ref) => tx.get(ref)))).filter((d) => d.exists())
        const outdated = meta.moved ? await outdatedOf(uid, vault, name, plain, tx) : new Set<string>()
        for (const d of plain) {
          const record = { ...d.data(), id: d.id } as Doc & { demo?: boolean }
          // an old version sees an empty app and may offer demo data: it must not mix with real students
          if (!(meta.moved && record.demo) && !outdated.has(d.id)) {
            const sealed = await sealRecord(vault, name, record)
            await vault.unseal(sealed.name, sealed.text) // throws rather than lose the plain copy
            tx.set(doc(sealedCol(uid), sealed.name), { text: sealed.text })
          }
          tx.delete(d.ref)
        }
      })
    }
  }
  await sealCalendarSettings(uid, vault)
  if (!meta.moved) await setDoc(vaultRef(uid), { keyId: vault.keyId, moved: true } satisfies VaultMeta)
}

/** The key of the last sync lists the events with the students' names. */
async function sealCalendarSettings(uid: string, vault: Vault) {
  await runTransaction(getApp().db, async (tx) => {
    const now = (await tx.get(vaultRef(uid))).data() as VaultMeta | undefined
    if (now?.keyId !== vault.keyId) throw new Error('The key has changed')
    const ref = doc(getApp().db, 'users', uid, 'meta', 'calendar')
    const stored = (await tx.get(ref)).data()
    if (stored && !isSealed(stored)) tx.set(ref, { text: await vault.seal(CALENDAR_NAME, await openSettings(vault, stored)) })
  })
}

/**
 * Ids of the plain records whose sealed copy was written later. The transaction has read both,
 * so it starts anew if either changes before it ends.
 */
async function outdatedOf(uid: string, vault: Vault, name: CollectionName, plain: DocumentSnapshot[], tx: Transaction) {
  const pairs = await Promise.all(
    plain.map(async (d) => ({ id: d.id, plain: d.ref.path, sealed: await tx.get(doc(sealedCol(uid), await vault.nameOf(name, d.id))) })),
  )
  const both = pairs.filter((p) => p.sealed.exists())
  if (both.length === 0) return new Set<string>()
  const { app, db } = getApp()
  const { host, ssl } = (db.toJSON() as { settings: { host: string; ssl: boolean } }).settings
  const token = await getAuth(app).currentUser!.getIdToken()
  const times = await updateTimes({ host, ssl, projectId: config.projectId!, token }, both.flatMap((p) => [p.plain, p.sealed.ref.path]))
  return new Set(both.filter((p) => times.get(p.sealed.ref.path)! > times.get(p.plain)!).map((p) => p.id))
}

/** Drops changes that have nowhere to go any more; the ones sealed with the given key stay. */
export const forgetUnsent = (uid: string, exceptKeyId?: string) => clearOutbox(uid, exceptKeyId).catch((e) => console.warn(e))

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
const pendingWritesSent = (ms = 20_000) => within(ms, waitForPendingWrites(getApp().db))

/** Fails if it takes longer: without a connection Firestore just keeps waiting. */
async function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('Firestore does not answer'), { code: 'unavailable' })), ms)
  })
  try {
    return await Promise.race([work, timeout])
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Firestore's offline copy still holds the records as they were before encryption or before signing out.
 * Call only with no listeners. Clearing it under another open tab would silently break saving there, and changes
 * that are not sent yet, also of another user of this device, would be lost: then it waits for the next start.
 */
async function dropOfflineCopy() {
  setPlainCopyLeft(true)
  try {
    if (!(await isOnlyTab())) return
    const old = getApp().db
    db = undefined
    await terminate(old)
    if ((await offlineCopy(config.projectId!)) !== 'sent') return
    await clearIndexedDbPersistence(old)
    setPlainCopyLeft(false)
  } catch (e) {
    console.warn(e)
  }
}

let dropping: Promise<void> | undefined

/** Finishes what `dropOfflineCopy` had to put off. Call before anything listens to Firestore. */
export function dropLeftOfflineCopy(uid: string) {
  // once at a time: a second run would open Firestore while the first one clears it
  dropping ??= dropLeft(uid).finally(() => (dropping = undefined))
  return dropping
}

/** With nobody signed in no copy is needed, whoever left it: also one from a version without encryption. */
export async function dropSignedOutCopy() {
  try {
    if ((await offlineCopy(config.projectId!)) === 'sent') await dropOfflineCopy()
  } catch (e) {
    console.warn(e)
  }
}

async function dropLeft(uid: string) {
  try {
    if (!localStorage.getItem(PLAIN_COPY_KEY) || !navigator.onLine || !(await isOnlyTab())) return
    // the records come back only from the server, and being online does not mean that it answers;
    // a poor connection must not hold up opening the app
    const ready = waitForPendingWrites(getApp().db).then(() => getDocFromServer(vaultRef(uid)))
    await within(3000, ready)
    await dropOfflineCopy()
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
      keepKeyForSealing(uid, vault.code)
      // changes made offline before the update would be missed otherwise
      await pendingWritesSent()
      await sealOldRecords(uid, vault)
      await dropOfflineCopy()
    },
    // the key's id last: until then the account still knows that its data is sealed
    async startOver(keyId) {
      const { db } = getApp()
      const deleteAll = (refs: DocumentReference[]) =>
        runTransaction(db, async (tx) => {
          // another device may have started over meanwhile, and these would be its new records
          if (((await tx.get(vaultRef(uid))).data() as VaultMeta | undefined)?.keyId !== keyId) throw new Error('The key has changed')
          for (const ref of refs) tx.delete(ref)
        })
      const { docs } = await getDocsFromServer(sealedCol(uid))
      for (const some of chunks(docs)) await deleteAll(some.map((d) => d.ref))
      await deleteAll([doc(db, 'users', uid, 'meta', 'calendar'), vaultRef(uid)])
      await forgetUnsent(uid)
    },
    watchKey: (keyId, onChange) => watchKeyChange(uid, keyId, onChange),
  }
}

/** Deletes these collections one after another; returns how many documents there were. */
async function deleteDocs(uid: string, names: string[]) {
  const { db } = getApp()
  let count = 0
  for (const name of names) {
    const { docs } = await getDocsFromServer(collection(db, 'users', uid, name))
    for (const some of chunks(docs)) {
      const batch = writeBatch(db)
      for (const d of some) batch.delete(d.ref)
      await batch.commit()
    }
    count += docs.length
  }
  return count
}

// ---------- deleting the account ----------

const DELETING_KEY = 'tutorweek:deleting:'

/** for private mode, where nothing is stored */
const deletingNow = new Set<string>()

function isDeleting(uid: string) {
  try {
    return deletingNow.has(uid) || localStorage.getItem(DELETING_KEY + uid) !== null
  } catch {
    return deletingNow.has(uid)
  }
}

function markDeleting(uid: string, on: boolean) {
  if (on) deletingNow.add(uid)
  else deletingNow.delete(uid)
  try {
    if (on) localStorage.setItem(DELETING_KEY + uid, '1')
    else localStorage.removeItem(DELETING_KEY + uid)
  } catch {
    // private mode: an interrupted deletion has to be started from the settings again
  }
}

/** Firebase deletes an account only within 5 minutes of signing in. */
const FRESH_MS = 4 * 60_000
/** when the user last confirmed in Google's window; null once Firebase says it was too long ago */
let confirmedAt: number | null = 0

function isFreshlySignedIn(user: User) {
  return confirmedAt !== null && Date.now() - Math.max(confirmedAt, Date.parse(user.metadata.lastSignInTime ?? '') || 0) < FRESH_MS
}

export function accountDeletion(uid: string): AccountDeletion {
  return {
    isStarted: () => isDeleting(uid),
    async confirm(withDrive) {
      const fresh = isFreshlySignedIn(getAuth(getApp().app).currentUser!)
      if (fresh && (!withDrive || driveToken(uid))) return
      try {
        await askForDrive(uid)
        confirmedAt = Date.now()
      } catch (e) {
        // no window in this browser, yet the sign-in is recent enough: only the key on Drive is out of reach
        if (fresh && deletionProblem(e) === 'window') throw new DriveError(403)
        throw e
      }
    },
    async run(withDrive) {
      // changes still on their way would land after the deletion
      await pendingWritesSent()
      markDeleting(uid, true)
      await deleteRecords(uid)
      // only now: until the records are gone, the key must be there
      if (withDrive) await deleteDriveKeys(uid)
      // whatever another device has written meanwhile: after the account nobody could delete it
      await deleteRecords(uid)
      await dropOfflineCopy()
      await forgetUnsent(uid)
      forgetDeviceKey(uid)
      stopSpareKeyReminder(uid)
      forgetToken()
      forgetBackupDate(uid)
      await deleteAuthUser()
      drive = null
      markDeleting(uid, false)
    },
    cancel: () => markDeleting(uid, false),
  }
}

/** Plain records first, the key's id last; again until nothing is found: another device may still be writing. */
async function deleteRecords(uid: string) {
  for (let pass = 0; (await deleteDocs(uid, [...COLLECTIONS, 'records', 'meta'])) > 0; pass++) {
    if (pass === 5) throw new Error('Records keep coming')
  }
}

async function deleteDriveKeys(uid: string) {
  const token = driveToken(uid)
  if (!token) throw new DriveError(401)
  try {
    await deleteKeysFromDrive(token)
  } catch (e) {
    if (e instanceof DriveError && e.noAccess) drive = null
    throw e
  }
}

async function deleteAuthUser() {
  const auth = getAuth(getApp().app)
  try {
    await deleteUser(auth.currentUser!)
  } catch (e) {
    const { code } = e as { code?: string }
    if (code === 'auth/requires-recent-login') confirmedAt = null
    // deleted by an earlier try whose answer got lost
    if (code !== 'auth/user-token-expired' && code !== 'auth/user-not-found') throw e
    await signOut(auth)
  }
}

/** Calls back once the account's data turns out to be sealed with another key (started over on another device). */
export function watchKeyChange(uid: string, keyId: string, onChange: () => void) {
  return onSnapshot(
    vaultRef(uid),
    // the changed document may be in the offline copy already: then the server only confirms it, which is a metadata change
    { includeMetadataChanges: true },
    (snap) => {
      // the offline copy may be behind this device's key, so only the server's answer counts
      if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return
      if ((snap.data() as VaultMeta | undefined)?.keyId !== keyId) onChange()
    },
    (e) => console.error(e),
  )
}

/** users/{uid}/records/{name} */
export function sealedRecords(uid: string, keyId: string): SealedRecords {
  return {
    watch(cb, onSynced) {
      let shown = false
      let waiting: ReturnType<typeof setTimeout> | undefined
      const stop = onSnapshot(
        sealedCol(uid),
        // with these the server's word that there really are no records comes as well
        { includeMetadataChanges: true },
        (snap) => {
          if (shown && snap.docChanges().length === 0) return onSynced?.(!snap.metadata.fromCache)
          // nothing on this device and no answer from the server: an empty app would look as if the data was lost
          if (!shown && snap.empty && snap.metadata.fromCache) {
            waiting ??= setTimeout(() => reportDataError('load', new Error('No records on this device, no connection')), 4000)
            return
          }
          shown = true
          clearTimeout(waiting)
          cb(snap.docs.map((d) => ({ name: d.id, text: (d.data() as { text: string }).text })))
          onSynced?.(!snap.metadata.fromCache)
        },
        (e) => {
          clearTimeout(waiting)
          reportDataError('load', e)
        },
      )
      return () => {
        clearTimeout(waiting)
        stop()
      }
    },
    async fetch() {
      const { docs } = await getDocsFromServer(sealedCol(uid))
      return docs.map((d) => ({ name: d.id, text: (d.data() as { text: string }).text }))
    },
    exchange(names, decide) {
      const checkUse = () => {
        if (isDeleting(uid)) throw new NotInUse('The account is being deleted')
      }
      checkUse()
      const work = runTransaction(getApp().db, async (tx) => {
        const refs = names.map((name) => doc(sealedCol(uid), name))
        const [meta, ...docs] = await Promise.all([vaultRef(uid), ...refs].map((ref) => tx.get(ref)))
        // records sealed with a replaced key would open nowhere
        if ((meta.data() as VaultMeta | undefined)?.keyId !== keyId) throw new NotInUse('The key has changed')
        const changes = await decide(new Map(docs.map((d) => [d.id, d.exists() ? (d.data() as { text: string }).text : null])))
        checkUse()
        for (const [name, text] of changes) {
          const ref = doc(sealedCol(uid), name)
          if (text === null) tx.delete(ref)
          else tx.set(ref, { text })
        }
      })
      return within(30_000, work)
    },
    async discard(names) {
      for (const some of chunks(names)) {
        await runTransaction(getApp().db, async (tx) => {
          // to a device that still has a replaced key, all the account's records look unreadable
          if (((await tx.get(vaultRef(uid))).data() as VaultMeta | undefined)?.keyId !== keyId) throw new Error('The key has changed')
          for (const name of some) tx.delete(doc(sealedCol(uid), name))
        })
      }
    },
  }
}
