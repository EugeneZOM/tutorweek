import { afterEach, describe, expect, it, vi } from 'vitest'
import { DriveError, deleteKeysFromDrive, findKeyOnDrive, saveKeyToDrive } from './driveKey'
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
    if (init.method === 'DELETE') {
      const at = files.findIndex((f) => f.id === id)
      if (at < 0) return new Response('', { status: 404 })
      files.splice(at, 1)
      return new Response(null, { status: 204 })
    }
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

  it('is found although another file is damaged', async () => {
    const files = fakeDrive()
    const a = await vault()
    await saveKeyToDrive('t', a)
    files.unshift({ id: 'bad', name: `tutorweek-key-${a.keyId}.json`, body: '{"code":' })
    expect((await findKeyOnDrive('t', a.keyId))?.code).toBe(a.code)
  })

  it('is not taken for saved when it cannot be read back', async () => {
    fakeDrive({ broken: true })
    await expect(saveKeyToDrive('t', await vault())).rejects.toThrow()
  })

  it('is deleted together with older keys and nothing else, as many times as asked', async () => {
    const files = fakeDrive()
    await saveKeyToDrive('t', await vault())
    await saveKeyToDrive('t', await vault())
    files.push({ id: 'x', name: 'something-else.json', body: '{}' })
    await deleteKeysFromDrive('t')
    await deleteKeysFromDrive('t')
    expect(files.map((f) => f.id)).toEqual(['x'])
  })

  it('counts as deleted when another device was first', async () => {
    const calls: string[] = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      calls.push(url)
      if (init.method === 'DELETE') return new Response('', { status: 404 })
      return Response.json(url.includes('pageToken=p2') ? { files: [{ id: 'b' }] } : { files: [{ id: 'a' }], nextPageToken: 'p2' })
    })
    await deleteKeysFromDrive('t')
    expect(calls.filter((c) => /files\/[ab]$/.test(c))).toHaveLength(2)
  })

  it('tells a refused access from a missing key', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 403 }))
    await expect(findKeyOnDrive('t')).rejects.toBeInstanceOf(DriveError)
  })

  it('tells a refused access from Drive being out of reach', async () => {
    const answer = async (status: number, error: object) => {
      vi.stubGlobal('fetch', async () => Response.json({ error }, { status }))
      return (await findKeyOnDrive('t').catch((e) => e)) as DriveError
    }
    expect((await answer(401, {})).noAccess).toBe(true)
    expect((await answer(403, { errors: [{ reason: 'insufficientPermissions' }], details: [{ reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' }] })).noAccess).toBe(true)
    const off = await answer(403, { errors: [{ reason: 'accessNotConfigured' }], details: [{ reason: 'SERVICE_DISABLED' }] })
    expect([off.noAccess, off.message]).toEqual([false, 'Google Drive: 403 SERVICE_DISABLED, accessNotConfigured'])
    expect((await answer(403, { errors: [{ reason: 'userRateLimitExceeded' }] })).noAccess).toBe(false)
    expect((await answer(500, {})).noAccess).toBe(false)
    const full = await answer(403, { errors: [{ reason: 'storageQuotaExceeded' }] })
    expect([full.noAccess, full.full]).toEqual([false, true])
    expect((await answer(403, { errors: [{ reason: 'domainPolicy' }] })).noAccess).toBe(false)
  })
})
