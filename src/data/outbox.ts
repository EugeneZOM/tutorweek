/**
 * Changes on their way to the server. Firestore has a queue of its own, but sends it without looking at what is there
 * by then; from here a change goes out together with a look at the record. Everything is sealed, as on the server.
 */
export interface OutboxEntry {
  /** name of the record; it has one entry however many times it is changed */
  name: string
  /** changes with every write of the entry */
  rev: string
  /** entries go out in the order they were made: a student before the payments */
  seq: number
  /** the record on the server that the change started from, null if there was none */
  base: string | null
  /** the change; once it is done, the record as it is on the server, null if it is gone */
  text: string | null
  /** what was last tried to be put on the server: found there, the change has arrived even if the answer got lost */
  sent?: string | null
  /** it is on the server, but the copy of the server's records may not show it yet; `seen` is what it may show until then */
  done?: { at: number; seen: (string | null)[] }
}

export interface Outbox {
  all(): Promise<OutboxEntry[]>
  /** Writes the entry, or removes it, if it is still the one with this `rev`; tells whether it was. */
  replace(name: string, rev: string | undefined, next: OutboxEntry | undefined): Promise<boolean>
  /** Runs one at a time among the open tabs. */
  exclusive<T>(run: () => Promise<T>): Promise<T>
  /** Calls back when another tab has changed something. */
  watch(cb: () => void): () => void
}

export class MemoryOutbox implements Outbox {
  private readonly entries = new Map<string, OutboxEntry>()

  async all() {
    return [...this.entries.values()]
  }

  async replace(name: string, rev: string | undefined, next: OutboxEntry | undefined) {
    if (this.entries.get(name)?.rev !== rev) return false
    if (next) this.entries.set(name, next)
    else this.entries.delete(name)
    return true
  }

  exclusive<T>(run: () => Promise<T>) {
    return run()
  }

  watch() {
    return () => {}
  }
}

const DB = 'tutorweek-outbox'
const STORE = 'entries'

type Stored = OutboxEntry & { owner: string }

const ownerOf = (uid: string, keyId: string) => `${uid}/${keyId}`
/** all entries of one owner */
const ofOwner = (owner: string) => IDBKeyRange.bound([owner], [owner, []])
/** all entries of an account, whatever the key */
const ofAccount = (uid: string) => IDBKeyRange.bound([`${uid}/`], [`${uid}/\uffff`])

let opening: Promise<IDBDatabase> | undefined

function open() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: ['owner', 'name'] })
    req.onsuccess = () => {
      const db = req.result
      // the browser may close it at any time, iOS does so in the background
      db.onclose = () => (opening = undefined)
      db.onversionchange = () => {
        db.close()
        opening = undefined
      }
      resolve(db)
    }
    req.onerror = () => reject(req.error)
  }).catch((e) => {
    opening = undefined
    throw e
  })
  return opening
}

/** The result once the transaction is complete, so that nothing is taken for saved before it is. */
async function inStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore, done: (result: T) => void) => void, again = true): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      let result: T
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB: aborted'))
      tx.onerror = () => reject(tx.error)
      run(tx.objectStore(STORE), (r) => (result = r))
    })
  } catch (e) {
    // a connection lost in the background looks alive until it is used
    const { name } = e as DOMException
    if (!again || (name !== 'InvalidStateError' && name !== 'UnknownError')) throw e
    opening = undefined
    return inStore(mode, run, false)
  }
}

export class DeviceOutbox implements Outbox {
  private readonly owner: string
  private readonly tabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(DB)

  constructor(uid: string, keyId: string) {
    this.owner = ownerOf(uid, keyId)
  }

  all() {
    return inStore<OutboxEntry[]>('readonly', (store, done) => {
      const req = store.getAll(ofOwner(this.owner))
      req.onsuccess = () => done(req.result as Stored[])
    })
  }

  async replace(name: string, rev: string | undefined, next: OutboxEntry | undefined) {
    const replaced = await inStore<boolean>('readwrite', (store, done) => {
      const req = store.get([this.owner, name])
      req.onsuccess = () => {
        const same = (req.result as Stored | undefined)?.rev === rev
        if (same && next) store.put({ ...next, owner: this.owner } satisfies Stored)
        else if (same) store.delete([this.owner, name])
        done(same)
      }
    })
    if (replaced) this.tabs?.postMessage(this.owner)
    return replaced
  }

  exclusive<T>(run: () => Promise<T>): Promise<T> {
    // without locks two tabs may send the same change: the second one finds it on the server
    return navigator.locks ? (navigator.locks.request(`${DB}:${this.owner}`, run) as Promise<T>) : run()
  }

  watch(cb: () => void) {
    const { tabs } = this
    if (!tabs) return () => {}
    const onMessage = (e: MessageEvent) => {
      if (e.data === this.owner) cb()
    }
    tabs.addEventListener('message', onMessage)
    return () => tabs.removeEventListener('message', onMessage)
  }
}

/** Changes that could only be kept in memory, by account. */
const unkept = new Map<string, MemoryOutbox>()

/** The outbox of an account on this device; in private mode, where nothing can be kept, one that lives with the tab. */
export async function openOutbox(uid: string, keyId: string): Promise<Outbox> {
  try {
    const outbox = new DeviceOutbox(uid, keyId)
    await outbox.all()
    return outbox
  } catch (e) {
    console.warn(e)
    const outbox = new MemoryOutbox()
    unkept.set(uid, outbox)
    return outbox
  }
}

/** How many changes of this account have not reached the server. */
export async function unsentCount(uid: string): Promise<number> {
  const unsent = (entries: OutboxEntry[]) => entries.filter((e) => !e.done).length
  const inMemory = unsent((await unkept.get(uid)?.all()) ?? [])
  if (typeof indexedDB === 'undefined') return inMemory
  const kept = await inStore<OutboxEntry[]>('readonly', (store, done) => {
    const req = store.getAll(ofAccount(uid))
    req.onsuccess = () => done(req.result as Stored[])
  })
  return inMemory + unsent(kept)
}

/** Forgets the account's changes, except those sealed with the given key. */
export async function clearOutbox(uid: string, exceptKeyId?: string): Promise<void> {
  if (!exceptKeyId) unkept.delete(uid)
  if (typeof indexedDB === 'undefined') return
  const kept = exceptKeyId && ownerOf(uid, exceptKeyId)
  await inStore<void>('readwrite', (store) => {
    const req = store.openKeyCursor(ofAccount(uid))
    req.onsuccess = () => {
      const cursor = req.result
      if (!cursor) return
      if ((cursor.primaryKey as string[])[0] !== kept) store.delete(cursor.primaryKey)
      cursor.continue()
    }
  })
}
