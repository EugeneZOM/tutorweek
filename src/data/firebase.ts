import { initializeApp, type FirebaseApp } from 'firebase/app'
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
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
import { COLLECTIONS, clean, emptyData, type Doc, type Store } from './store'

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

export const isFirebaseConfigured = Boolean(config.apiKey && config.projectId)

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
  return signOut(getAuth(getApp().app))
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
      onSnapshot(this.col(name), (snap) => {
        data = { ...data, [name]: snap.docs.map((d) => ({ ...d.data(), id: d.id })) }
        loaded.add(name)
        if (loaded.size === COLLECTIONS.length) cb(data)
      }),
    )
    return () => unsubs.forEach((u) => u())
  }

  async put<T extends Doc>(name: CollectionName, d: T) {
    const { id, ...rest } = clean(d) as Doc & Record<string, unknown>
    // not awaited on purpose: offline writes resolve only after reaching the server
    void setDoc(doc(this.col(name), id), rest)
  }

  async remove(name: CollectionName, id: string) {
    void deleteDoc(doc(this.col(name), id))
  }
}
