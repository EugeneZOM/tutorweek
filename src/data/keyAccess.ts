import { Vault, newCode } from './vault'

/** What getting to the key needs from the outside (implemented in firebase.ts). */
export interface KeyAccess {
  /** the id of the key the account's data is sealed with, null if there is none yet; needs the internet */
  currentKeyId(): Promise<string | null>
  /** the key saved on this device, whether or not it is still the account's */
  findOnDevice(): Promise<Vault | null>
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
  /** deletes everything sealed with this key, together with its id; fails if the account has another key by now */
  startOver(keyId: string): Promise<void>
  /** calls back when the account's key is no longer this one; returns how to stop */
  watchKey(keyId: string, onChange: () => void): () => void
}

/** The account's key if it is at hand without another tap; otherwise the id of the key to ask for, null if there is none yet. */
export async function lookUpKey(access: KeyAccess): Promise<Vault | string | null> {
  const keyId = await access.currentKeyId()
  if (!keyId) return null
  const onDevice = await access.findOnDevice()
  if (onDevice?.keyId === keyId) return onDevice
  const onDrive = access.hasDrive() ? await access.findOnDrive(keyId).catch(() => null) : null
  return onDrive ?? keyId
}

/**
 * The key for an account that has none. A key from before comes first: if the account's record of it was lost,
 * a new key would leave the sealed data closed for good.
 */
export async function keyForSetup(access: KeyAccess, withDrive: boolean): Promise<Vault> {
  // Drive before anything else: its window opens only straight from a tap
  const onDrive = withDrive ? await access.findOnDrive() : null
  return (await access.findOnDevice()) ?? onDrive ?? (await Vault.open(await newCode()))!
}
