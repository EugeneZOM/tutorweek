import { today } from '../domain/dates'
import { settledStarts } from '../domain/occurrences'
import type { AppData, CollectionName, DateStr, Schedule } from '../domain/types'
import { withTrialMark } from './demo'
import { emptyData, type Store } from './store'

/**
 * The store the screens write to. Before any change it writes down the starts that weekly days of an early version
 * only imply: the change must not move them. It knows the data from its subscription.
 */
export function settlingStore(rawStore: Store): Store {
  /** what was loaded last */
  let latest: AppData = emptyData()
  /**
   * Starts written down, yet not seen in `latest`: the cloud shows a change only later. Written again, the day
   * as it was before would undo what has been changed in it since.
   */
  const written = new Map<string, DateStr>()
  /** Returns the start of the record being changed, if it was only implied. */
  const settleStarts = (name: CollectionName, id: string) => {
    const settled = settledStarts(latest, today())
    for (const known of written.keys()) if (!settled.some((s) => s.id === known)) written.delete(known)
    for (const s of settled) {
      if (written.has(s.id)) continue
      written.set(s.id, s.from)
      if (name !== 'schedules' || s.id !== id) void rawStore.put('schedules', s, { automatic: true })
    }
    return name === 'schedules' ? written.get(id) : undefined
  }
  return {
    subscribe: (cb) =>
      rawStore.subscribe((data) => {
        latest = data
        cb(data)
      }),
    put: (name, doc) => {
      const start = settleStarts(name, doc.id)
      return rawStore.put(name, withTrialMark(latest, name, start && !(doc as Partial<Schedule>).from ? { ...doc, from: start } : doc))
    },
    remove: (name, id) => {
      settleStarts(name, id)
      return rawStore.remove(name, id)
    },
  }
}
