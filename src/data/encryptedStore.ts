import { AUTOMATIC, changedParts, stamp, type Version } from '../domain/merge'
import type { AppData, CollectionName } from '../domain/types'
import { reportDataError } from './errors'
import { reportLostChanges, type LostChange } from './lostChanges'
import { MemoryOutbox, type Outbox, type OutboxEntry } from './outbox'
import { isRemoval, sealRecord, type Content, type Removal, type SealedRecord } from './sealing'
import { removalsToWithdraw, settleChanges, studentsNeeded } from './sending'
import { COLLECTIONS, clean, emptyData, newId, type Doc, type PutOptions, type Store } from './store'
import type { Vault } from './vault'

export { sealRecord, type SealedRecord }

/** Where sealed records are kept: Firestore in the app, memory in tests. */
export interface SealedRecords {
  /** `onSynced` tells whether the records are the server's latest or a copy that may be behind */
  watch(cb: (records: SealedRecord[]) => void, onSynced?: (synced: boolean) => void): () => void
  /** all records, from the server itself */
  fetch(): Promise<SealedRecord[]>
  /**
   * Shows `decide` these records as they are on the server (null for none) and makes the changes it returns, all at
   * once and only if nobody has touched the records in between; `decide` may be called again.
   */
  exchange(names: string[], decide: (found: Map<string, string | null>) => Promise<Map<string, string | null>>): Promise<void>
  /** deletes records for good, only while the account's key is still this one */
  discard(names: string[]): Promise<void>
}

/** Nothing may be sent any more: the account is being deleted or has got another key. */
export class NotInUse extends Error {}

/** The entry has been changed while it was being sent. */
class EntryChanged extends Error {}

/** A new record takes three operations: two reads and a write; Firestore allows 500 writes at a time. */
const AT_ONCE = 100
/** how long the server's records may take to show a change that is there */
const SHOWN_AFTER = 10_000
const RETRY_FROM = 3000
const RETRY_UP_TO = 60_000

/** No connection, or somebody else was faster: worth trying again without a word. */
const TEMPORARY = ['unavailable', 'deadline-exceeded', 'aborted', 'cancelled', 'failed-precondition']
const codeOf = (e: unknown) => (e as { code?: string } | null)?.code

export class EncryptedStore implements Store {
  private readonly records: SealedRecords
  private readonly vault: Vault
  private readonly outbox: Promise<Outbox>
  /** changes are written down in the order they were made, however long each takes to encrypt */
  private queue: Promise<void> = Promise.resolve()
  /** the server's records as far as they are known here */
  private server = new Map<string, string>()
  private loaded = false
  private synced = false
  /** the outbox as this tab knows it */
  private entries = new Map<string, OutboxEntry>()
  /** reads and writes of the outbox take turns: a list read before a write must not replace what it brought */
  private access: Promise<unknown> = Promise.resolve()
  private lastSeq = 0
  /** what sealed texts turned out to be: a burst of changes must not open everything again and again */
  private opened = new Map<string, Promise<Content | Removal | null>>()
  /** names of the records this key does not open */
  private closed: string[] = []
  private listener: ((d: AppData) => void) | null = null
  private unsentListener: ((count: number) => void) | null = null
  private turn = 0
  private sending: Promise<void> | null = null
  private sendAgain = false
  private retryDelay = RETRY_FROM
  private retryTimer: ReturnType<typeof setTimeout> | undefined
  private shownTimer: ReturnType<typeof setTimeout> | undefined
  private tabTimer: ReturnType<typeof setTimeout> | undefined

  constructor(records: SealedRecords, vault: Vault, outbox: Promise<Outbox> = Promise.resolve(new MemoryOutbox())) {
    this.records = records
    this.vault = vault
    this.outbox = outbox
  }

  subscribe(cb: (d: AppData) => void) {
    this.listener = cb
    const stops: (() => void)[] = []
    let stopped = false
    const wake = () => {
      this.retryDelay = RETRY_FROM
      void this.send()
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') wake()
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', wake)
      document.addEventListener('visibilitychange', onVisible)
      stops.push(() => {
        window.removeEventListener('online', wake)
        document.removeEventListener('visibilitychange', onVisible)
      })
    }
    void this.outbox.then(async (outbox) => {
      // what waits in the outbox belongs on the screen from the start
      await this.reload().catch((e) => reportDataError('load', e))
      if (stopped) return
      stops.push(
        outbox.watch(() => {
          // sending many changes, the other tab calls many times
          clearTimeout(this.tabTimer)
          this.tabTimer = setTimeout(() => {
            this.reload().then(
              () => {
                this.show()
                // the other tab may be closed before it gets to it
                void this.send()
              },
              (e) => console.warn(e),
            )
          }, 100)
        }),
        this.records.watch(
          (records) => {
            this.server = new Map(records.map((r) => [r.name, r.text]))
            this.loaded = true
            this.forgetShown()
            this.show()
          },
          (synced) => {
            const before = this.synced
            this.synced = synced
            if (synced && !before) {
              if (this.forgetShown()) this.show()
              wake()
            }
          },
        ),
      )
    })
    return () => {
      stopped = true
      this.listener = null
      this.turn++
      clearTimeout(this.retryTimer)
      clearTimeout(this.shownTimer)
      clearTimeout(this.tabTimer)
      for (const stop of stops) stop()
    }
  }

  watchUnsent(cb: (count: number) => void) {
    this.unsentListener = cb
    cb(this.waiting().length)
    return () => {
      if (this.unsentListener === cb) this.unsentListener = null
    }
  }

  put<T extends Doc>(collection: CollectionName, doc: T, { automatic = false }: PutOptions = {}) {
    return this.change(collection, doc.id, async (before) => {
      const after = clean(doc)
      if (before && changedParts(collection, before.doc, after).length === 0) return null
      return (await sealRecord(this.vault, collection, after, stamp(collection, before, after, automatic ? AUTOMATIC : Date.now()))).text
    })
  }

  remove(collection: CollectionName, id: string) {
    return this.change(collection, id, async (before, name, base) => {
      if (!before && base === null) return null
      const { studentId } = (before?.doc ?? {}) as { studentId?: string }
      return this.vault.seal(name, clean({ collection, id, studentId, removed: Date.now() } satisfies Removal))
    })
  }

  undecryptable() {
    return this.closed.length
  }

  discardUndecryptable() {
    return this.records.discard(this.closed)
  }

  // ---------- writing down ----------

  /** `make` gets the record as it is on the screen and returns the sealed change, or null if there is none. */
  private change(collection: CollectionName, id: string, make: (before: Version | undefined, name: string, base: string | null) => Promise<string | null>) {
    this.queue = this.queue
      .then(async () => {
        const name = await this.vault.nameOf(collection, id)
        for (;;) {
          const prev = this.entries.get(name)
          const waiting = prev && !prev.done ? prev : undefined
          const shown = prev ? prev.text : (this.server.get(name) ?? null)
          const base = waiting ? waiting.base : shown
          const content = shown === null ? null : await this.open(name, shown)
          const removed = !!content && isRemoval(content)
          const text = await make(content && !isRemoval(content) ? content : undefined, name, removed ? null : shown)
          if (text === null) return
          const seq = waiting?.seq ?? (this.lastSeq = Math.max(this.lastSeq + 1, Date.now()))
          const next: OutboxEntry = { name, rev: newId(), seq, base, text, ...(waiting?.sent !== undefined && { sent: waiting.sent }) }
          if (await this.replace(name, prev?.rev, next)) break
          // sent meanwhile, or changed in another tab
          await this.reload()
        }
        this.show()
        void this.send()
      })
      .catch((e) => reportDataError('save', e))
    return this.queue
  }

  private inTurn<T>(run: (outbox: Outbox) => Promise<T>): Promise<T> {
    const result = this.access.then(async () => run(await this.outbox))
    this.access = result.catch(() => {})
    return result
  }

  private async reload() {
    await this.inTurn(async (outbox) => {
      const all = await outbox.all()
      this.entries = new Map(all.map((e) => [e.name, e]))
      this.lastSeq = all.reduce((max, e) => Math.max(max, e.seq), this.lastSeq)
      this.unsentListener?.(this.waiting().length)
    })
    this.forgetShown()
  }

  private replace(name: string, rev: string | undefined, next: OutboxEntry | undefined) {
    return this.inTurn(async (outbox) => {
      const replaced = await outbox.replace(name, rev, next)
      if (replaced && next) this.entries.set(name, next)
      else if (replaced) this.entries.delete(name)
      this.unsentListener?.(this.waiting().length)
      return replaced
    })
  }

  // ---------- showing ----------

  private open = (name: string, text: string) => {
    let content = this.opened.get(text)
    if (!content) {
      content = this.vault.unseal(name, text).then(
        (c) => c as Content | Removal,
        (e) => {
          reportDataError('decrypt', e)
          return null
        },
      )
      this.opened.set(text, content)
    }
    return content
  }

  /** The server's records with the changes that are not there yet. */
  private show() {
    if (!this.listener || !this.loaded) return
    const turn = ++this.turn
    const texts = new Map<string, string | null>(this.server)
    for (const e of this.entries.values()) texts.set(e.name, e.text)
    const shown = [...texts].filter((r): r is [string, string] => r[1] !== null)
    void Promise.all(shown.map(([name, text]) => this.open(name, text))).then((contents) => {
      // a newer state is already on its way
      if (turn !== this.turn) return
      const inUse = new Set<string | null>([...this.server.values(), ...[...this.entries.values()].flatMap((e) => [e.text, e.base])])
      for (const text of this.opened.keys()) if (!inUse.has(text)) this.opened.delete(text)
      this.closed = shown.filter((_, i) => !contents[i]).map(([name]) => name)
      const data = emptyData()
      for (const content of contents) {
        if (content && !isRemoval(content) && COLLECTIONS.includes(content.collection)) (data[content.collection] as Doc[]).push(content.doc)
      }
      // the order Firestore gives records in: by id, not by their hidden names
      for (const c of COLLECTIONS) (data[c] as Doc[]).sort((a, b) => (a.id < b.id ? -1 : 1))
      this.listener?.(data)
    })
  }

  /** Lets go of the changes that the server's records already show; tells whether there were any. */
  private forgetShown() {
    clearTimeout(this.shownTimer)
    if (!this.loaded) return false
    let some = false
    let wait = Infinity
    for (const entry of this.entries.values()) {
      if (!entry.done) continue
      const there = this.server.get(entry.name) ?? null
      const left = this.synced ? entry.done.at + SHOWN_AFTER - Date.now() : Infinity
      if (there !== entry.text && entry.done.seen.includes(there) && left > 0) {
        wait = Math.min(wait, left)
        continue
      }
      this.entries.delete(entry.name)
      some = true
      this.replace(entry.name, entry.rev, undefined).catch((e) => console.warn(e))
    }
    if (wait < Infinity && this.listener) {
      this.shownTimer = setTimeout(() => {
        if (this.forgetShown()) this.show()
      }, wait)
    }
    return some
  }

  // ---------- sending ----------

  /** Sends what waits in the outbox; without a connection tries again later. */
  private send(): Promise<void> {
    if (this.sending) {
      this.sendAgain = true
      return this.sending
    }
    this.sending = this.sendAll().finally(() => {
      this.sending = null
      if (!this.sendAgain) return
      this.sendAgain = false
      void this.send()
    })
    return this.sending
  }

  private waiting = () => [...this.entries.values()].filter((e) => !e.done).sort((a, b) => a.seq - b.seq)

  private async sendAll() {
    clearTimeout(this.retryTimer)
    if (!this.listener || !this.loaded || this.waiting().length === 0) return
    let failure: unknown
    /** entries the server refuses whatever else goes with them */
    const refused = new Set<string>()
    try {
      if (navigator.onLine === false) return
      const outbox = await this.outbox
      await outbox.exclusive(async () => {
        await this.reload()
        await this.withdrawRemovals()
        let atOnce = AT_ONCE
        while (this.listener) {
          const some = this.waiting()
            .filter((e) => !refused.has(e.rev))
            .slice(0, atOnce)
          if (some.length === 0) break
          try {
            await this.sendSome(some)
          } catch (e) {
            if (e instanceof EntryChanged) await this.reload()
            else if (codeOf(e) !== 'invalid-argument') throw e
            // one bad record must not hold up the others: find it
            else if (some.length > 1) atOnce = 1
            else {
              refused.add(this.entries.get(some[0].name)?.rev ?? some[0].rev)
              failure = e
            }
          }
        }
      })
    } catch (e) {
      failure = e
    }
    if (!failure) {
      this.retryDelay = RETRY_FROM
      return
    }
    if (failure instanceof NotInUse || !this.listener) return console.warn(failure)
    if (TEMPORARY.includes(codeOf(failure) ?? '')) console.warn(failure)
    // said once, not with every try
    else if (this.retryDelay === RETRY_FROM) reportDataError('save', failure)
    this.retryTimer = setTimeout(() => void this.send(), this.retryDelay)
    this.retryDelay = Math.min(this.retryDelay * 2, RETRY_UP_TO)
  }

  private async sendSome(entries: OutboxEntry[]) {
    const current = new Map(entries.map((e) => [e.name, e]))
    const students = await studentsNeeded(this.vault, this.open, entries)
    let found = new Map<string, string | null>()
    let outcomes: Awaited<ReturnType<typeof settleChanges>> = new Map()
    await this.records.exchange([...new Set([...current.keys(), ...students.values()])], async (there) => {
      found = there
      outcomes = await settleChanges(this.vault, this.open, [...current.values()], students, there)
      const writes = new Map([...outcomes].filter(([, o]) => o.write).map(([name, o]) => [name, o.text]))
      // written down first: if the answer gets lost, this tells that the change has arrived
      for (const [name, text] of writes) await this.markSent(current, name, text)
      return writes
    })
    const lost: LostChange[] = []
    for (const [name, { text, lost: change }] of outcomes) {
      const { base, sent: _, ...entry } = current.get(name)!
      const next: OutboxEntry = { ...entry, base, text, rev: newId(), done: { at: Date.now(), seen: [base, found.get(name) ?? null] } }
      // changed again on the way: it stays in the outbox and goes out next
      if (!(await this.replace(name, entry.rev, next))) continue
      if (change) lost.push(change)
    }
    await this.reload()
    this.show()
    if (lost.length > 0) reportLostChanges(lost)
  }

  private async markSent(current: Map<string, OutboxEntry>, name: string, sent: string | null) {
    const entry = current.get(name)!
    const next = { ...entry, sent, rev: newId() }
    if (!(await this.replace(name, entry.rev, next))) throw new EntryChanged()
    current.set(name, next)
  }

  /** Before a student is removed for good: see `removalsToWithdraw`. */
  private async withdrawRemovals() {
    const waiting = this.waiting()
    const contents = await Promise.all(waiting.map((e) => (e.text === null ? null : this.open(e.name, e.text))))
    if (!contents.some((c) => c && isRemoval(c) && c.collection === 'students')) return
    const there = new Map((await this.records.fetch()).map((r) => [r.name, r.text]))
    const { entries, lost } = await removalsToWithdraw(this.open, waiting, there)
    if (entries.length === 0) return
    for (const e of entries) await this.replace(e.name, e.rev, undefined)
    await this.reload()
    this.show()
    reportLostChanges(lost)
  }
}
