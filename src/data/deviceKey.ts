/**
 * The key on this device, so that the app opens without asking and works offline.
 * Whoever can read it here can open the app and see the same data anyway.
 */
const KEY = 'tutorweek:key:'
/** the old records are still being sealed with this key: the app must not open yet */
const SEALING = 'tutorweek:sealing:'

export function deviceKey(uid: string): string | null {
  try {
    return localStorage.getItem(KEY + uid)
  } catch {
    return null
  }
}

/** Kept before the first record is sealed: if sealing is interrupted, this may be the only copy of the key. */
export function keepKeyForSealing(uid: string, code: string) {
  try {
    localStorage.setItem(SEALING + uid, '1')
    localStorage.setItem(KEY + uid, code)
  } catch {
    // private mode: nothing can be kept
  }
}

export function isSealingUnfinished(uid: string) {
  try {
    return localStorage.getItem(SEALING + uid) !== null
  } catch {
    return false
  }
}

export function saveDeviceKey(uid: string, code: string) {
  try {
    localStorage.setItem(KEY + uid, code)
    localStorage.removeItem(SEALING + uid)
  } catch {
    // private mode: the key will be asked for on the next start
  }
}

export function forgetDeviceKey(uid: string) {
  try {
    localStorage.removeItem(KEY + uid)
    localStorage.removeItem(SEALING + uid)
  } catch {
    // nothing was stored
  }
}
