import type { Times, Version } from '../domain/merge'
import type { CollectionName } from '../domain/types'
import { clean, type Doc } from './store'
import type { Vault } from './vault'

export interface SealedRecord {
  name: string
  text: string
}

/** The collection is inside the sealed text too: from outside all records look the same. */
export interface Content extends Version {
  collection: CollectionName
}

/** A removal waiting in the outbox; the server never gets it. */
export interface Removal {
  collection: CollectionName
  id: string
  studentId?: string
  /** when it was removed here */
  removed: number
}

export const isRemoval = (c: Content | Removal): c is Removal => 'removed' in c

export async function sealRecord(vault: Vault, collection: CollectionName, doc: Doc, times?: Times): Promise<SealedRecord> {
  const name = await vault.nameOf(collection, doc.id)
  return { name, text: await vault.seal(name, { collection, doc: clean(doc), ...(times && { times }) } satisfies Content) }
}
