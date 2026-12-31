import type { CollectionName } from './types'

/**
 * Brings together a record changed on two devices. A record is compared by parts: a part changed on one side only is
 * taken from there, and of one changed on both sides the later edit stays.
 */

type Doc = { id: string }
type Fields = Record<string, unknown>

/** When each part was last edited, by the clock of the device it was edited on; `*` stands for the parts not listed. */
export type Times = Record<string, number>

export interface Version {
  doc: Doc
  /** missing in records of app versions that did not note it */
  times?: Times
}

/** Changes the app makes by itself: any edit by the user counts as later. */
export const AUTOMATIC = 0

/** Fields that make sense only together; the first one names the part. The others are parts of their own. */
const TOGETHER: Record<CollectionName, string[][] | 'whole'> = {
  subjects: [],
  students: [['archived', 'endedAt']],
  schedules: [['time', 'weekday', 'duration', 'from', 'to', 'removed', 'studentId']],
  lessons: [['start', 'duration', 'status', 'price', 'chargeMissed', 'pausedBy', 'studentId', 'scheduleId', 'plannedStart']],
  payments: 'whole',
  breaks: [['from', 'to', 'studentId']],
  notes: 'whole',
  goals: [['state', 'startedAt', 'doneAt', 'studentId']],
}

const WHOLE = 'record'
/** the single contact of early versions turns into the list, with ids made up on each device: they are one part then */
const CONTACTS = 'contacts'

/** Lists whose items are parts: by what an item is known. */
const LISTS: Partial<Record<CollectionName, Record<string, string>>> = {
  students: { prices: 'from', contacts: 'id' },
  goals: { topics: 'id' },
}

/** The same text for equal values, whatever the order of their fields; empty fields are as good as missing. */
function canonical(value: unknown): string | undefined {
  if (value === undefined || value === '') return undefined
  return JSON.stringify(value, (_, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v)
            .filter(([, x]) => x !== undefined && x !== '')
            .sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : v,
  )
}

function partsOf(collection: CollectionName, doc: Doc | undefined, oneContact: boolean): Map<string, unknown> {
  const parts = new Map<string, unknown>()
  if (!doc) return parts
  const { id: _, ...fields } = doc as Doc & Fields
  const together = TOGETHER[collection]
  if (together === 'whole') return parts.set(WHOLE, fields)
  const left: Fields = { ...fields }
  const take = (names: string[]) => {
    const taken: Fields = {}
    for (const name of names) {
      if (left[name] !== undefined) taken[name] = left[name]
      delete left[name]
    }
    if (Object.keys(taken).length > 0) parts.set(names[0], taken)
  }
  for (const names of together) take(names)
  if (collection === 'students' && oneContact) take([CONTACTS, 'contact'])
  for (const [list, key] of Object.entries(LISTS[collection] ?? {})) {
    if (!Array.isArray(left[list])) continue
    for (const item of left[list] as Fields[]) parts.set(`${list}/${String(item?.[key])}`, item)
    delete left[list]
  }
  for (const [name, value] of Object.entries(left)) if (value !== undefined) parts.set(name, value)
  return parts
}

function assemble(collection: CollectionName, id: string, parts: Map<string, unknown>, oneContact: boolean, versions: Doc[]): Doc {
  if (TOGETHER[collection] === 'whole') return { ...(parts.get(WHOLE) as Fields), id }
  const grouped = new Set([...TOGETHER[collection].map(([first]) => first), ...(oneContact ? [CONTACTS] : [])])
  const doc: Doc & Fields = { id }
  // an emptied list stays a list
  const lists = Object.keys(LISTS[collection] ?? {})
  for (const list of lists) {
    if (!(oneContact && list === CONTACTS) && versions.some((v) => Array.isArray((v as Doc & Fields)[list]))) doc[list] = []
  }
  for (const [part, value] of parts) {
    const list = part.split('/', 1)[0]
    if (grouped.has(part)) Object.assign(doc, value)
    else if (list !== part && lists.includes(list)) (doc[list] as unknown[]).push(value)
    else doc[part] = value
  }
  return doc
}

const hasOneContact = (docs: (Doc | undefined)[]) => docs.some((d) => !!(d as { contact?: unknown } | undefined)?.contact)

export const timeOf = (times: Times | undefined, part: string): number | undefined => times?.[part] ?? times?.['*']

/** The parts in which two versions of a record differ. */
export function changedParts(collection: CollectionName, before: Doc | undefined, after: Doc | undefined): string[] {
  const oneContact = hasOneContact([before, after])
  const [a, b] = [before, after].map((d) => partsOf(collection, d, oneContact))
  return [...new Set([...a.keys(), ...b.keys()])].filter((part) => canonical(a.get(part)) !== canonical(b.get(part)))
}

/** Times of a record after an edit at `now`. */
export function stamp(collection: CollectionName, before: Version | undefined, after: Doc, now: number): Times {
  if (!before) return { '*': now }
  return { ...before.times, ...Object.fromEntries(changedParts(collection, before.doc, after).map((part) => [part, now])) }
}

export interface Merged extends Version {
  /** parts edited here that gave way to a later edit on the other side */
  lost: string[]
}

/** `base` is what the edit here started from; undefined if the record was not there yet. */
export function merge(collection: CollectionName, base: Version | undefined, mine: Version, theirs: Version): Merged {
  const docs = [base?.doc, mine.doc, theirs.doc]
  const oneContact = hasOneContact(docs)
  const [b, m, t] = docs.map((d) => partsOf(collection, d, oneContact))
  const parts = new Map<string, unknown>()
  const times: Times = { ...theirs.times }
  // times of parts that are gone; the parts there are get their own below
  delete times['*']
  const lost: string[] = []
  for (const part of new Set([...m.keys(), ...t.keys(), ...b.keys()])) {
    const [was, here, there] = [b, m, t].map((p) => canonical(p.get(part)))
    const [timeWas, timeHere, timeThere] = [base, mine, theirs].map((v) => timeOf(v?.times, part))
    // an edit that was sent and then taken back equals the base, but its time tells
    const editedHere = here !== was || (mine.times?.[part] ?? AUTOMATIC) > (timeWas ?? AUTOMATIC)
    let takeMine = editedHere
    if (editedHere && here !== there && there !== was) {
      // without a time it was written by an old version: nothing says that it came first
      takeMine = timeThere !== undefined && (timeHere ?? AUTOMATIC) >= timeThere
      if (!takeMine && timeHere) lost.push(part)
    }
    const from = takeMine ? m : t
    if (from.has(part)) parts.set(part, from.get(part))
    const time = here === there ? Math.max(timeHere ?? -1, timeThere ?? -1) : ((takeMine ? timeHere : timeThere) ?? -1)
    if (time >= 0) times[part] = time
    else delete times[part]
  }
  return { doc: assemble(collection, mine.doc.id, parts, oneContact, [mine.doc, theirs.doc]), times, lost }
}

/** Whether the record has been edited after `time` by someone who did not know it was to be removed. */
export function editedSince(collection: CollectionName, base: Version | undefined, theirs: Version, time: number): boolean {
  return changedParts(collection, base?.doc, theirs.doc).some((part) => (timeOf(theirs.times, part) ?? Infinity) > time)
}
