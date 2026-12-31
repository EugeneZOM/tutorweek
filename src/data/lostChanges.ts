import type { CollectionName } from '../domain/types'
import type { Doc } from './store'

/** A change made here that did not go in because of what another device has done meanwhile. */
export interface LostChange {
  collection: CollectionName
  /** the record as it was wanted here; for a removal, as it stays */
  doc: Doc
  reason:
    /** the same was changed later there: see `parts` */
    | 'changed'
    /** the record, or its student, was deleted there */
    | 'deleted'
    /** deleted here, but changed later there: the record stays */
    | 'kept'
  /** parts of the record as `domain/merge` names them */
  parts: string[]
}

const listeners = new Set<(changes: LostChange[]) => void>()

export function reportLostChanges(changes: LostChange[]) {
  for (const l of listeners) l(changes)
}

export function onLostChanges(l: (changes: LostChange[]) => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
