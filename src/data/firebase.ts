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
  collection,
  deleteDoc,
  doc,
  initializeFirestore,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  setDoc,
  type Firestore,
} from 'firebase/firestore'
import type { AppData, CollectionName } from '../domain/types'
import { config } from './config'
import { reportDataError } from './errors'
import { CALENDAR_SCOPE, type CalendarAccess, type CalendarSettings } from './googleCalendar'
import { COLLECTIONS, clean, emptyData, type Doc, type Store } from './store'

let app: FirebaseApp | undefined
let db: Firestore | undefined

function getApp() {
  if (!app) {
    app = initializeApp(config)
    db = initializeFirestore(app, {
      // offline-first: data is cached in IndexedDB and synced when online
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      ignoreUndefinedProperties: true,
    })
  }
  return { app, db: db! }
}

export function watchUser(cb: (user: User | null) => void) {
  return onAuthStateChanged(getAuth(getApp().app), cb)
}

export async function signIn() {
  const auth = getAuth(getApp().app)
  const provider = new GoogleAuthProvider()
  try {
    await signInWithPopup(auth, provider)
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
  return signOut(getAuth(getApp().app))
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
export function calendarAccess(uid: string): CalendarAccess {
  const ref = () => doc(getApp().db, 'users', uid, 'meta', 'calendar')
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
    watch: (cb) =>
      onSnapshot(
        ref(),
        (snap) => cb((snap.data() as CalendarSettings | undefined) ?? { enabled: false }),
        (e) => reportDataError('calendar', e),
      ),
    save: (s) => void setDoc(ref(), clean(s)).catch((e) => reportDataError('save', e)),
  }
}

/** users/{uid}/{collection}/{id} */
export class FirestoreStore implements Store {
  private readonly uid: string
  constructor(uid: string) {
    this.uid = uid
  }

  private col(name: CollectionName) {
    return collection(getApp().db, 'users', this.uid, name)
  }

  subscribe(cb: (d: AppData) => void) {
    let data = emptyData()
    const loaded = new Set<CollectionName>()
    const unsubs = COLLECTIONS.map((name) =>
      onSnapshot(
        this.col(name),
        (snap) => {
          data = { ...data, [name]: snap.docs.map((d) => ({ ...d.data(), id: d.id })) }
          loaded.add(name)
          if (loaded.size === COLLECTIONS.length) cb(data)
        },
        (e) => reportDataError('load', e),
      ),
    )
    return () => unsubs.forEach((u) => u())
  }

  async put<T extends Doc>(name: CollectionName, d: T) {
    const { id, ...rest } = clean(d) as Doc & Record<string, unknown>
    // not awaited on purpose: offline writes resolve only after reaching the server
    void setDoc(doc(this.col(name), id), rest).catch((e) => reportDataError('save', e))
  }

  async remove(name: CollectionName, id: string) {
    void deleteDoc(doc(this.col(name), id)).catch((e) => reportDataError('save', e))
  }
}
