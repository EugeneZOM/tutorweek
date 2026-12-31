import { afterEach, expect, it, vi } from 'vitest'
import { updateTimes } from './updateTimes'

afterEach(() => vi.unstubAllGlobals())

it('returns times that compare as text, without the missing documents', async () => {
  const root = 'projects/p/databases/(default)/documents'
  const found = (id: string, updateTime: string) => ({ found: { name: `${root}/${id}`, updateTime } })
  const asked = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json([found('a', '2026-01-01T10:00:00Z'), found('b', '2026-01-01T10:00:00.5Z'), found('c', '2026-01-01T10:00:00.123456Z'), { missing: `${root}/d` }]),
  )
  vi.stubGlobal('fetch', asked)
  const times = await updateTimes({ host: 'h', ssl: true, projectId: 'p', token: 't' }, ['a', 'b', 'c', 'd'])
  expect([...times].sort((x, y) => (x[1] < y[1] ? -1 : 1)).map(([id]) => id)).toEqual(['a', 'c', 'b'])
  expect(asked.mock.calls[0][0]).toBe(`https://h/v1/${root}:batchGet`)
})

it('fails rather than guess when the server refuses', async () => {
  vi.stubGlobal('fetch', async () => new Response('', { status: 403 }))
  await expect(updateTimes({ host: 'h', ssl: true, projectId: 'p', token: 't' }, ['a'])).rejects.toThrow('403')
})
