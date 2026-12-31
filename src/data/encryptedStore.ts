import type { AppData, CollectionName } from '../domain/types'
import { reportDataError } from './errors'
import { COLLECTIONS, clean, emptyData, type Doc, type Store } from './store'
import type { Vault } from './vault'

export interface SealedRecord {
  name: string
  text: string
}

/** Where sealed records are kept: Firestore in the app, memory in tests. */
export interface SealedRecords {
  watch(cb: (records: SealedRecord[]) => void): () => void
  set(record: SealedRecord): void
  remove(name: string): void
  /** deletes records for good, only while the account's key is still this one */
  discard(names: string[]): Promise<void>
}

/** The collection is inside the sealed text too: from outside all records look the same. */
interface Content {
  collection: CollectionName
  doc: Doc
}

export async function sealRecord(vault: Vault, collection: CollectionName, doc: Doc): Promise<SealedRecord> {
  const name = await vault.nameOf(collection, doc.id)
  return { name, text: await vault.seal(name, { collection, doc: clean(doc) } satisfies Content) }
}

export class EncryptedStore implements Store {
  private readonly records: SealedRecords
  private readonly vault: Vault
  /** changes go out in the order they were made, however long each takes to encrypt */
  private queue: Promise<void> = Promise.resolve()
  /** names of the records this key does not open */
  private closed: string[] = []

  constructor(records: SealedRecords, vault: Vault) {
    this.records = records
    this.vault = vault
  }

  subscribe(cb: (d: AppData) => void) {
    // filled as records open, not when a state is complete: a burst of changes must not open everything again and again
    const opened = new Map<string, { text: string; content: Content | null }>()
    let latest = 0
    const stop = this.records.watch((records) => {
      const turn = ++latest
      const open = async ({ name, text }: SealedRecord) => {
        const before = opened.get(name)
        if (before?.text === text) return before.content
        const content = await this.vault.unseal(name, text).then(
          (c) => c as Content,
          (e) => {
            reportDataError('decrypt', e)
            return null
          },
        )
        opened.set(name, { text, content })
        return content
      }
      void Promise.all(records.map(open)).then((contents) => {
        // a newer state is already on its way
        if (turn !== latest) return
        const present = new Set(records.map((r) => r.name))
        for (const name of opened.keys()) if (!present.has(name)) opened.delete(name)
        this.closed = records.filter((_, i) => !contents[i]).map((r) => r.name)
        const data = emptyData()
        for (const content of contents) {
          if (content && COLLECTIONS.includes(content.collection)) (data[content.collection] as Doc[]).push(content.doc)
        }
        // the order Firestore gives records in: by id, not by their hidden names
        for (const c of COLLECTIONS) (data[c] as Doc[]).sort((a, b) => (a.id < b.id ? -1 : 1))
        cb(data)
      })
    })
    return () => {
      latest = Infinity
      stop()
    }
  }

  put<T extends Doc>(collection: CollectionName, doc: T) {
    return this.enqueue(async () => this.records.set(await sealRecord(this.vault, collection, doc)))
  }

  remove(collection: CollectionName, id: string) {
    return this.enqueue(async () => this.records.remove(await this.vault.nameOf(collection, id)))
  }

  undecryptable() {
    return this.closed.length
  }

  discardUndecryptable() {
    return this.records.discard(this.closed)
  }

  private enqueue(change: () => Promise<void>) {
    this.queue = this.queue.then(change).catch((e) => reportDataError('save', e))
    return this.queue
  }
}
