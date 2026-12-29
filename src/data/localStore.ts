import type { AppData, CollectionName } from '../domain/types'
import { reportDataError } from './errors'
import { clean, emptyData, type Doc, type Store } from './store'

const KEY = 'tutorweek:data:v1'
const UNREADABLE_KEY = `${KEY}:unreadable`
const SAVED_KEY = `${UNREADABLE_KEY}-saved`

/** Device-only store used when Firebase is not configured (development / demo). */
export class LocalStore implements Store {
  private data: AppData
  private listeners = new Set<(d: AppData) => void>()

  constructor() {
    this.data = emptyData()
    let raw: string | null = null
    try {
      raw = localStorage.getItem(KEY)
      if (raw) this.data = { ...emptyData(), ...JSON.parse(raw) }
    } catch {
      // storage unavailable or corrupt: start empty, keeping unreadable text from being overwritten
      try {
        if (raw) {
          localStorage.setItem(UNREADABLE_KEY, raw)
          localStorage.removeItem(SAVED_KEY)
        }
      } catch {
        // no room for a copy
      }
    }
  }

  unreadable() {
    try {
      return localStorage.getItem(SAVED_KEY) ? null : localStorage.getItem(UNREADABLE_KEY)
    } catch {
      return null
    }
  }

  unreadableSaved() {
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
      localStorage.setItem(KEY, JSON.stringify(next))
    } catch (e) {
      // quota or private mode: the change lives only until the app is closed
      reportDataError('save', e)
    }
    for (const l of this.listeners) l(next)
  }
}
