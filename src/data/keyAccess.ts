import type { Vault } from './vault'

/** What getting to the key needs from the outside (implemented in firebase.ts). */
export interface KeyAccess {
  /** the id of the key the account's data is sealed with, null if there is none yet; needs the internet */
  currentKeyId(): Promise<string | null>
  /** true right after signing in: Drive can then be read without a window */
  hasDrive(): boolean
  /** may open a Google window, so call it straight from a tap unless `hasDrive` */
  findOnDrive(keyId?: string): Promise<Vault | null>
  saveToDrive(vault: Vault): Promise<void>
  /** makes this the account's key; returns the id of the key that is in force, another one if a different device was first */
  claim(vault: Vault): Promise<string>
  /** the key was created without showing the code: suggest saving it later */
  remindOfCode(): void
  /** seals records left from before encryption or written by an old version of the app */
  sealOldRecords(vault: Vault): Promise<void>
  /** deletes everything that is sealed, together with the key's id */
  startOver(): Promise<void>
}
