import type { AppData, CollectionName } from '../domain/types'

export type Doc = { id: string }

export interface PutOptions {
  /** the app's own doing, not the user's: gives way to any edit made on another device */
  automatic?: boolean
}

export interface Store {
  /** text of earlier data that could not be read, still waiting to be saved by the user */
  unreadable?(): string | null
  unreadableSaved?(): void
  /** how many records the account's key does not open */
  undecryptable?(): number
  discardUndecryptable?(): Promise<void>
  /** how many changes have not reached the server; absent where there is none */
  watchUnsent?(cb: (count: number) => void): () => void
  subscribe(cb: (data: AppData) => void): () => void
  put<T extends Doc>(collection: CollectionName, doc: T, options?: PutOptions): Promise<void>
  remove(collection: CollectionName, id: string): Promise<void>
}

export const COLLECTIONS: CollectionName[] = ['subjects', 'students', 'schedules', 'lessons', 'payments', 'breaks', 'notes', 'goals']

export const emptyData = (): AppData => ({ subjects: [], students: [], schedules: [], lessons: [], payments: [], breaks: [], notes: [], goals: [] })

export const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 20)

/** Drops undefined fields so docs can be stored as-is. */
export function clean<T extends object>(doc: T): T {
  return Object.fromEntries(Object.entries(doc).filter(([, v]) => v !== undefined && v !== '')) as T
}
