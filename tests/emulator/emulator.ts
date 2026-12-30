import { deleteApp, initializeApp } from 'firebase/app'
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore'

export const PROJECT = 'demo-tutorweek'
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':')

export function toEmulator(db: Firestore, uid?: string) {
  connectFirestoreEmulator(db, host, Number(port), uid ? { mockUserToken: uid === 'owner' ? 'owner' : { sub: uid } } : {})
  return db
}

let n = 0
const apps: ReturnType<typeof initializeApp>[] = []

/** A database as seen by this user; 'owner' passes by the rules, no uid is a guest. */
export function dbOf(uid?: string) {
  const app = initializeApp({ projectId: PROJECT, apiKey: 'fake' }, `test-${n++}`)
  apps.push(app)
  return toEmulator(getFirestore(app), uid)
}

export const closeAll = () => Promise.all(apps.splice(0).map((a) => deleteApp(a)))

export async function wipe() {
  const res = await fetch(`http://${host}:${port}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' })
  if (!res.ok) throw new Error(`Emulator: ${res.status}`)
}
