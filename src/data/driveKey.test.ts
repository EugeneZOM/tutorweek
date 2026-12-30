import { afterEach, describe, expect, it, vi } from 'vitest'
import { DriveError, findKeyOnDrive, saveKeyToDrive } from './driveKey'
import { Vault, newCode } from './vault'

/** Just enough of the Drive API: list, read, multipart upload. */
function fakeDrive({ broken = false } = {}) {
  const files: { id: string; name: string; body: string }[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const u = new URL(url)
    if (u.pathname.startsWith('/upload/')) {
      const [meta, body] = [...String(init.body).matchAll(/\r\n\r\n(.*)\r\n/g)].map((m) => m[1])
      expect(JSON.parse(meta).parents).toEqual(['appDataFolder'])
      files.unshift({ id: `f${files.length}`, name: JSON.parse(meta).name, body: broken ? '{}' : body })
      return Response.json({ id: files[0].id })
    }
    const id = /files\/(.+)$/.exec(u.pathname)?.[1]
    if (id) return new Response(files.find((f) => f.id === id)!.body)
    expect(u.searchParams.get('spaces')).toBe('appDataFolder')
    const [, exact, text] = /^name (=|contains) '(.+)'$/.exec(u.searchParams.get('q')!)!
    return Response.json({ files: files.filter((f) => (exact === '=' ? f.name === text : f.name.includes(text))) })
  })
  return files
}

afterEach(() => vi.unstubAllGlobals())
const vault = async () => (await Vault.open(await newCode()))!

describe('the key on Google Drive', () => {
  it('is saved once and found by its id', async () => {
    const files = fakeDrive()
    const [a, b] = [await vault(), await vault()]
    expect(await findKeyOnDrive('t')).toBeNull()
    await saveKeyToDrive('t', a)
    await saveKeyToDrive('t', a)
    await saveKeyToDrive('t', b)
    expect(files).toHaveLength(2)
    expect((await findKeyOnDrive('t', a.keyId))?.code).toBe(a.code)
    expect((await findKeyOnDrive('t'))?.keyId).toBe(b.keyId)
  })

  it('is not taken for saved when it cannot be read back', async () => {
    fakeDrive({ broken: true })
    await expect(saveKeyToDrive('t', await vault())).rejects.toThrow()
  })

  it('tells a refused access from a missing key', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 403 }))
    await expect(findKeyOnDrive('t')).rejects.toBeInstanceOf(DriveError)
  })
})
