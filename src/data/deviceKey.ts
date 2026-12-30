/**
 * The key on this device, so that the app opens without asking and works offline.
 * Whoever can read it here can open the app and see the same data anyway.
 */
const KEY = 'tutorweek:key:'

export function deviceKey(uid: string): string | null {
  try {
    return localStorage.getItem(KEY + uid)
  } catch {
    return null
  }
}

export function saveDeviceKey(uid: string, code: string) {
  try {
    localStorage.setItem(KEY + uid, code)
  } catch {
    // private mode: the key will be asked for on the next start
  }
}

export function forgetDeviceKey(uid: string) {
  try {
    localStorage.removeItem(KEY + uid)
  } catch {
    // nothing was stored
  }
}
