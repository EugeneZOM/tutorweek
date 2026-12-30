import { afterEach, describe, expect, it, vi } from 'vitest'
import { LocalStore } from './localStore'

const KEY = 'tutorweek:data:v1'

function storage(initial: string, full = false) {
  const items = new Map([[KEY, initial]])
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full && k !== KEY) throw new Error('quota')
      items.set(k, v)
    },
    removeItem: (k: string) => items.delete(k),
  })
  return items
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('two open tabs', () => {
  it('a change in one is not written over by the other', async () => {
    const items = storage('{}')
    let onStorage: (e: { key: string; newValue: string | null }) => void = () => {}
    vi.stubGlobal('window', { addEventListener: (_: string, l: typeof onStorage) => (onStorage = l) })
    const store = new LocalStore()
    const seen = vi.fn()
    store.subscribe(seen)

    items.set(KEY, JSON.stringify({ notes: [{ id: 'other' }] }))
    onStorage({ key: KEY, newValue: items.get(KEY)! })
    expect(seen.mock.lastCall![0].notes).toEqual([{ id: 'other' }])

    await store.put('notes', { id: 'mine' })
    expect(JSON.parse(items.get(KEY)!).notes).toEqual([{ id: 'other' }, { id: 'mine' }])

    onStorage({ key: KEY, newValue: '{broken' })
    onStorage({ key: KEY, newValue: null })
    expect(seen.mock.lastCall![0].notes).toHaveLength(2)
  })
})

describe('unreadable local data', () => {
  it.each(['{broken', '{"lessons":null}', '{"students":[null]}'])('is copied aside: %s', (raw) => {
    const items = storage(raw)
    expect(new LocalStore().unreadable()).toBe(raw)
    expect(items.get(`${KEY}:unreadable`)).toBe(raw)
  })

  it('stays dismissed once saved, until something else is unreadable', () => {
    const items = storage('{broken')
    new LocalStore().unreadableSaved()
    expect(new LocalStore().unreadable()).toBeNull()
    items.set(KEY, '{worse')
    expect(new LocalStore().unreadable()).toBe('{worse')
  })

  it('is not written over while there is no room for a copy', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const items = storage('{broken', true)
    const store = new LocalStore()
    await store.put('notes', { id: 'n' })
    expect(items.get(KEY)).toBe('{broken')
    expect(store.unreadable()).toBe('{broken')
    store.unreadableSaved()
    await store.put('notes', { id: 'm' })
    expect(items.get(KEY)).toContain('"m"')
  })
})
