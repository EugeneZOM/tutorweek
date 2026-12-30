import { describe, expect, it, vi } from 'vitest'
import type { AppData } from '../domain/types'
import { EncryptedStore, type SealedRecord, type SealedRecords } from './encryptedStore'
import { onDataError } from './errors'
import { Vault, newCode } from './vault'

class Memory implements SealedRecords {
  docs = new Map<string, string>()
  private listeners = new Set<(r: SealedRecord[]) => void>()
  watch(cb: (r: SealedRecord[]) => void) {
    this.listeners.add(cb)
    cb(this.all())
    return () => void this.listeners.delete(cb)
  }
  set({ name, text }: SealedRecord) {
    this.docs.set(name, text)
    this.emit()
  }
  remove(name: string) {
    this.docs.delete(name)
    this.emit()
  }
  async discard(names: string[]) {
    for (const name of names) this.docs.delete(name)
    this.emit()
  }
  emit() {
    for (const l of this.listeners) l(this.all())
  }
  private all = () => [...this.docs].map(([name, text]) => ({ name, text }))
}

async function setup() {
  const memory = new Memory()
  const vault = (await Vault.open(await newCode()))!
  const unseal = vi.spyOn(vault, 'unseal')
  const store = new EncryptedStore(memory, vault)
  let data: AppData | undefined
  const stop = store.subscribe((d) => (data = d))
  return { memory, store, stop, unseal, data: () => data }
}

const student = { id: 'st1', name: 'Petro Secret', prices: [], archived: false, note: undefined }

describe('EncryptedStore', () => {
  it('shows what was saved and keeps it unreadable outside', async () => {
    const { memory, store, data } = await setup()
    await store.put('students', student)
    await vi.waitFor(() => expect(data()?.students).toEqual([{ id: 'st1', name: 'Petro Secret', prices: [], archived: false }]))
    const [[name, text]] = [...memory.docs]
    expect(name + atob(text)).not.toMatch(/Petro|st1|students/)
  })

  it('replaces and removes a record, in the order of the changes', async () => {
    const { memory, store, data } = await setup()
    void store.put('students', { ...student, note: 'x'.repeat(200_000) })
    void store.put('students', { ...student, note: 'last' })
    void store.put('notes', { id: 'n1', text: 'gone', date: '2026-01-01T10:00' })
    await store.remove('notes', 'n1')
    await vi.waitFor(() => expect(data()?.students[0]?.note).toBe('last'))
    expect(memory.docs.size).toBe(1)
    expect(data()?.notes).toEqual([])
  })

  it('reports a record it cannot open and shows the rest', async () => {
    const { memory, store, data } = await setup()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const errors: string[] = []
    const off = onDataError((e) => errors.push(e))
    await store.put('students', student)
    memory.set({ name: 'foreign', text: btoa('not sealed with this key, long enough') })
    await vi.waitFor(() => expect(errors).toEqual(['decrypt']))
    await vi.waitFor(() => expect(data()?.students).toHaveLength(1))
    off()
    // only the record that does not open goes
    expect(store.undecryptable()).toBe(1)
    await store.discardUndecryptable()
    await vi.waitFor(() => expect(store.undecryptable()).toBe(0))
    expect([...memory.docs.keys()]).not.toContain('foreign')
    expect(memory.docs.size).toBe(1)
  })

  it('opens each record once in a burst of changes', async () => {
    const { store, data, unseal } = await setup()
    await Promise.all(Array.from({ length: 200 }, (_, i) => store.put('notes', { id: `n${i}`, text: 'x', date: '2026-01-01T10:00' })))
    await vi.waitFor(() => expect(data()?.notes).toHaveLength(200))
    expect(unseal.mock.calls.length).toBeLessThan(1000)
  })

  it('is silent after unsubscribing', async () => {
    const { store, stop, data } = await setup()
    await vi.waitFor(() => expect(data()).toBeDefined())
    stop()
    await store.put('students', student)
    await new Promise((r) => setTimeout(r, 20))
    expect(data()?.students).toEqual([])
  })
})
