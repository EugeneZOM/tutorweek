import { describe, expect, it } from 'vitest'
import { Vault, newCode } from './vault'

const vault = async (code?: string) => (await Vault.open(code ?? (await newCode())))!

describe('recovery code', () => {
  it('opens the same key however it is typed', async () => {
    const code = await newCode()
    expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){6}[0-9A-HJKMNP-TV-Z]{4}$/)
    const a = await vault(code)
    const b = await vault(` ${code.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o').replace(/1/g, 'l')} `)
    expect(b.keyId).toBe(a.keyId)
    expect(b.code).toBe(code)
  })

  it('rejects mistakes', async () => {
    const code = await newCode()
    for (const bad of ['', code.slice(1), `${code}0`, code.replace(/^./, 'U')]) expect(await Vault.open(bad)).toBeNull()
    // a 12-bit checksum misses one change in 4096, so try a few codes
    const missed = await Promise.all(
      Array.from({ length: 20 }, async () => {
        const c = await newCode()
        return Vault.open(c.slice(0, 5) + (c[5] === '2' ? '3' : '2') + c.slice(6))
      }),
    )
    expect(missed.filter(Boolean).length).toBeLessThan(3)
  })
})

describe('sealing', () => {
  it('gives the value back and does not repeat itself', async () => {
    const v = await vault()
    const value = { name: 'Їжак 🦔', amount: 12.5 }
    const [a, b] = [await v.seal('n', value), await v.seal('n', value)]
    expect(a).not.toBe(b)
    expect(await v.unseal('n', a)).toEqual(value)
  })

  it('does not open with another key, under another name or when damaged', async () => {
    const [v, other] = [await vault(), await vault()]
    const text = await v.seal('n', { a: 1 })
    await expect(other.unseal('n', text)).rejects.toThrow()
    await expect(v.unseal('m', text)).rejects.toThrow()
    const damaged = text.slice(0, 20) + (text[20] === 'A' ? 'B' : 'A') + text.slice(21)
    await expect(v.unseal('n', damaged)).rejects.toThrow()
  })

  it('names records the same way every time without showing the id', async () => {
    const v = await vault()
    const name = await v.nameOf('lessons', 's1_2026-11-13')
    expect(await v.nameOf('lessons', 's1_2026-11-13')).toBe(name)
    expect(await v.nameOf('notes', 's1_2026-11-13')).not.toBe(name)
    expect(name).toMatch(/^[0-9a-f]{40}$/)
  })
})
