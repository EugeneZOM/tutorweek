import { describe, expect, it } from 'vitest'
import { keyForSetup, lookUpKey, type KeyAccess } from './keyAccess'
import { Vault, newCode } from './vault'

const newVault = async () => (await Vault.open(await newCode()))!

function fake(s: { keyId?: string; device?: Vault; drive?: Vault[]; signedInNow?: boolean; driveFails?: boolean }): KeyAccess {
  return {
    currentKeyId: async () => s.keyId ?? null,
    findOnDevice: async () => s.device ?? null,
    hasDrive: () => !!s.signedInNow,
    findOnDrive: async (id) => {
      if (s.driveFails) throw new Error('403')
      return s.drive?.find((v) => !id || v.keyId === id) ?? null
    },
  } as KeyAccess
}

describe('looking the key up', () => {
  it('uses the key at hand and asks only when there is none', async () => {
    const [mine, old] = [await newVault(), await newVault()]
    const keyId = mine.keyId
    expect(await lookUpKey(fake({}))).toBeNull()
    expect(await lookUpKey(fake({ keyId, device: mine }))).toBe(mine)
    expect(await lookUpKey(fake({ keyId, device: old, drive: [mine], signedInNow: true }))).toBe(mine)
    expect(await lookUpKey(fake({ keyId, device: old, drive: [mine] }))).toBe(keyId)
    expect(await lookUpKey(fake({ keyId, signedInNow: true, driveFails: true }))).toBe(keyId)
  })
})

describe('the key for an account without one', () => {
  it('is an earlier key as long as there is any', async () => {
    const [device, drive] = [await newVault(), await newVault()]
    expect(await keyForSetup(fake({ device, drive: [drive] }), true)).toBe(device)
    expect(await keyForSetup(fake({ device, driveFails: true }), false)).toBe(device)
    expect(await keyForSetup(fake({ drive: [drive] }), true)).toBe(drive)
    expect([device.keyId, drive.keyId]).not.toContain((await keyForSetup(fake({}), true)).keyId)
  })

  it('is not created behind the back of a failing Drive', async () => {
    await expect(keyForSetup(fake({ driveFails: true }), true)).rejects.toThrow()
  })
})
