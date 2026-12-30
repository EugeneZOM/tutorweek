/**
 * What Firestore's offline copy on this device holds. Firestore itself tells only about the user who is signed in,
 * but changes of someone who signed out offline wait in the same database, so this looks into it directly.
 */
export type OfflineCopy =
  /** there is no copy, or it is not where this version of Firestore keeps it: leave it alone */
  | 'none'
  | 'sent'
  /** some user's changes have not reached the server */
  | 'unsent'

export async function offlineCopy(projectId: string): Promise<OfflineCopy> {
  if (typeof indexedDB === 'undefined') return 'none'
  const db = await new Promise<IDBDatabase | null>((resolve, reject) => {
    const req = indexedDB.open(`firestore/[DEFAULT]/${projectId}/main`)
    // only looking: opening must not create it
    req.onupgradeneeded = () => req.transaction!.abort()
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => (req.error?.name === 'AbortError' ? resolve(null) : reject(req.error))
  })
  if (!db) return 'none'
  try {
    if (!db.objectStoreNames.contains('mutations')) return 'none'
    return await new Promise((resolve, reject) => {
      const req = db.transaction('mutations').objectStore('mutations').count()
      req.onsuccess = () => resolve(req.result > 0 ? 'unsent' : 'sent')
      req.onerror = () => reject(req.error)
    })
  } finally {
    db.close()
  }
}
