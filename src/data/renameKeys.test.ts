import { describe, expect, it } from 'vitest'
import { parseBackup } from './backup'
import { renameKeys } from './renameKeys'

function fakeStorage(init: Record<string, string>) {
  const map = new Map(Object.entries(init))
  return {
    map,
    get length() {
      return map.size
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  }
}

describe('rename from teacher-space', () => {
  it('moves old keys and leaves other keys alone', () => {
    const s = fakeStorage({ 'teacher-space:data:v1': 'data', 'teacher-space:theme': 'dark', other: '1' })
    renameKeys(s)
    expect(Object.fromEntries(s.map)).toEqual({ 'tutorweek:data:v1': 'data', 'tutorweek:theme': 'dark', other: '1' })
  })

  it('does not overwrite a value already saved under the new name', () => {
    const s = fakeStorage({ 'teacher-space:theme': 'dark', 'tutorweek:theme': 'light' })
    renameKeys(s)
    expect(s.map.get('tutorweek:theme')).toBe('light')
  })

  it('restores backups made under the old name', () => {
    expect(() => parseBackup(JSON.stringify({ app: 'teacher-space', version: 1, data: {} }))).not.toThrow()
    expect(() => parseBackup(JSON.stringify({ app: 'something-else', version: 1, data: {} }))).toThrow()
  })
})
