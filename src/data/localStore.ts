import type { AppData, CollectionName } from '../domain/types'
import { reportDataError } from './errors'
import { COLLECTIONS, clean, emptyData, type Doc, type Store } from './store'

const KEY = 'tutorweek:data:v1'
const UNREADABLE_KEY = `${KEY}:unreadable`
const SAVED_KEY = `${UNREADABLE_KEY}-saved`

/** The stored data; throws if it is not lists of records, which nothing further on can cope with. */
function read(raw: string): AppData {
  const data = { ...emptyData(), ...JSON.parse(raw) } as AppData
  const sound = COLLECTIONS.every((c) => Array.isArray(data[c]) && (data[c] as unknown[]).every((d) => !!d && typeof d === 'object'))
  if (!sound) throw new Error('not app data')
  return data
}

/** Device-only store used when Firebase is not configured (development / demo). */
export class LocalStore implements Store {
  private data: AppData
  private listeners = new Set<(d: AppData) => void>()
  /** unreadable text there was no room to copy: nothing is written over it until the user has it */
  private uncopied: string | null = null

  constructor() {
    this.data = emptyData()
    let raw: string | null = null
    try {
      raw = localStorage.getItem(KEY)
      if (raw) this.data = read(raw)
    } catch {
      // storage unavailable or corrupt: start empty, keeping unreadable text from being overwritten
      try {
        // the same text read again keeps its "already saved" mark
        if (raw && raw !== localStorage.getItem(UNREADABLE_KEY)) {
          localStorage.setItem(UNREADABLE_KEY, raw)
          localStorage.removeItem(SAVED_KEY)
        }
      } catch {
        this.uncopied = raw
      }
    }
    // another tab saved: take its data over, or the next change here would write the old one back
    if (typeof window !== 'undefined') window.addEventListener('storage', this.onStorage)
  }

  private onStorage = (e: StorageEvent) => {
    if (e.key !== KEY || !e.newValue) return
    try {
      this.data = read(e.newValue)
    } catch {
      return // keep what this tab has
    }
    for (const l of this.listeners) l(this.data)
  }

  unreadable() {
    if (this.uncopied !== null) return this.uncopied
    try {
      return localStorage.getItem(SAVED_KEY) ? null : localStorage.getItem(UNREADABLE_KEY)
    } catch {
      return null
    }
  }

  unreadableSaved() {
    this.uncopied = null
    try {
      localStorage.setItem(SAVED_KEY, '1')
    } catch {
      // the notice will simply come back
    }
  }

  subscribe(cb: (d: AppData) => void) {
    this.listeners.add(cb)
    cb(this.data)
    return () => {
      this.listeners.delete(cb)
    }
  }

  async put<T extends Doc>(collection: CollectionName, doc: T) {
    const list = this.data[collection] as Doc[]
    const next = [...list.filter((d) => d.id !== doc.id), clean(doc)]
    this.commit({ ...this.data, [collection]: next })
  }

  async remove(collection: CollectionName, id: string) {
    const list = this.data[collection] as Doc[]
    this.commit({ ...this.data, [collection]: list.filter((d) => d.id !== id) })
  }

  private commit(next: AppData) {
    this.data = next
    try {
      if (this.uncopied !== null) throw new Error('unreadable data is still the only copy')
      localStorage.setItem(KEY, JSON.stringify(next))
    } catch (e) {
      // quota or private mode: the change lives only until the app is closed
      reportDataError('save', e)
    }
    for (const l of this.listeners) l(next)
  }
}
