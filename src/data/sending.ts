import { changedParts, editedSince, merge, timeOf } from '../domain/merge'
import type { LostChange } from './lostChanges'
import type { OutboxEntry } from './outbox'
import { isRemoval, sealRecord, type Content, type Removal } from './sealing'
import type { Doc } from './store'
import type { Vault } from './vault'

/** Opens sealed text; null if it does not open. */
export type Open = (name: string, text: string) => Promise<Content | Removal | null>

export interface Outcome {
  /** the record as it is to be on the server, null for none */
  text: string | null
  /** whether that differs from what is there */
  write: boolean
  lost?: LostChange
}

const studentOf = (c: Content | Removal) => (isRemoval(c) ? c.studentId : (c.doc as Doc & { studentId?: string }).studentId)

/** Names of the students that must be there for new records to go in. */
export async function studentsNeeded(vault: Vault, open: Open, entries: OutboxEntry[]): Promise<Map<string, string>> {
  const needed = new Map<string, string>()
  for (const e of entries) {
    const mine = e.base === null && e.text !== null ? await open(e.name, e.text) : null
    const studentId = mine && !isRemoval(mine) ? studentOf(mine) : undefined
    if (studentId) needed.set(e.name, await vault.nameOf('students', studentId))
  }
  return needed
}

/** What becomes of the changes, given what is on the server now: `found` has every record they need. */
export async function settleChanges(
  vault: Vault,
  open: Open,
  entries: OutboxEntry[],
  students: Map<string, string>,
  found: Map<string, string | null>,
): Promise<Map<string, Outcome>> {
  const outcomes = new Map<string, Outcome>()
  const present = (name: string) => (outcomes.has(name) ? outcomes.get(name)!.text !== null : !!found.get(name))
  const version = async (name: string, text: string | null) => {
    const content = text === null ? null : await open(name, text)
    return content && !isRemoval(content) ? content : undefined
  }
  for (const entry of entries) {
    const there = found.get(entry.name) ?? null
    const stay: Outcome = { text: there, write: false }
    const settle = async (): Promise<Outcome> => {
      const mine = entry.text === null ? null : await open(entry.name, entry.text)
      if (!mine) return stay
      const { collection } = mine
      const theirs = await version(entry.name, there)
      const base = await version(entry.name, entry.base)

      if (isRemoval(mine)) {
        if (there === null) return stay
        if (theirs && there !== entry.base && editedSince(collection, base, theirs, mine.removed)) {
          return { ...stay, lost: { collection, doc: theirs.doc, reason: 'kept', parts: [] } }
        }
        return { text: null, write: true }
      }

      if (there === null) {
        const student = students.get(entry.name)
        // gone because of a removal sent from here, after which the record was added again
        const removedHere = entry.sent === null
        if ((entry.base !== null && !removedHere) || (student && !present(student))) {
          const byUser = changedParts(collection, base?.doc, mine.doc).some((part) => timeOf(mine.times, part))
          return byUser ? { ...stay, lost: { collection, doc: mine.doc, reason: 'deleted', parts: [] } } : stay
        }
        return { text: entry.text, write: true }
      }
      // nobody else has touched it, or what is there cannot be opened with this key anyway
      if (there === entry.base || !theirs) return { text: entry.text, write: there !== entry.text }
      const merged = merge(collection, base, mine, theirs)
      const lost: LostChange | undefined = merged.lost.length > 0 ? { collection, doc: mine.doc, reason: 'changed', parts: merged.lost } : undefined
      if (changedParts(collection, theirs.doc, merged.doc).length === 0) return { ...stay, lost }
      return { text: (await sealRecord(vault, collection, merged.doc, merged.times)).text, write: true, lost }
    }
    outcomes.set(entry.name, await settle())
  }
  return outcomes
}

/**
 * Removing a student removes all their records, and half of them must not stay. So if another device has worked with
 * the student since, everything does. Returns the entries to withdraw. `there` is every record on the server.
 */
export async function removalsToWithdraw(open: Open, entries: OutboxEntry[], there: Map<string, string>): Promise<{ entries: OutboxEntry[]; lost: LostChange[] }> {
  const removals = new Map<string, { entry: OutboxEntry; removal: Removal }>()
  for (const entry of entries) {
    const mine = entry.text === null ? null : await open(entry.name, entry.text)
    if (mine && isRemoval(mine)) removals.set(entry.name, { entry, removal: mine })
  }
  const students = new Set([...removals.values()].filter((r) => r.removal.collection === 'students').map((r) => r.removal.id))
  const present = new Map<string, Doc>()
  const touched = new Set<string>()
  for (const [name, text] of there) {
    const theirs = await open(name, text)
    if (!theirs || isRemoval(theirs)) continue
    const student = theirs.collection === 'students' ? theirs.doc.id : studentOf(theirs)
    if (!student || !students.has(student)) continue
    if (theirs.collection === 'students') present.set(student, theirs.doc)
    const mine = removals.get(name)
    if (mine?.entry.base === text) continue
    const base = mine?.entry.base ? await open(name, mine.entry.base) : null
    // a record not removed here is one this device has not known of
    if (!mine || editedSince(theirs.collection, base && !isRemoval(base) ? base : undefined, theirs, mine.removal.removed)) touched.add(student)
  }
  const kept = [...touched].filter((id) => present.has(id))
  return {
    entries: [...removals.values()].filter(({ removal: r }) => kept.includes((r.collection === 'students' ? r.id : r.studentId) ?? '')).map((r) => r.entry),
    lost: kept.map((id) => ({ collection: 'students', doc: present.get(id)!, reason: 'kept', parts: [] })),
  }
}
