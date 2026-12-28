const OLD = 'teacher-space:'
const NEW = 'tutorweek:'

type Keys = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>

/** Moves values saved under the app's former name. A value already under the new key wins. */
export function renameKeys(storage: Keys) {
  const old: string[] = []
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i)
    if (k?.startsWith(OLD)) old.push(k)
  }
  for (const k of old) {
    const next = NEW + k.slice(OLD.length)
    if (storage.getItem(next) !== null) continue
    const value = storage.getItem(k)!
    // free the space first, so a nearly full storage can still take the copy
    storage.removeItem(k)
    try {
      storage.setItem(next, value)
    } catch {
      storage.setItem(k, value)
    }
  }
}
