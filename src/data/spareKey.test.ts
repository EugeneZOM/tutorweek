import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { isSpareKeyReminderDue, postponeSpareKeyReminder, startSpareKeyReminder, stopSpareKeyReminder } from './spareKey'

const items = new Map<string, string>()
beforeEach(() => {
  items.clear()
  vi.stubGlobal('localStorage', { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => items.set(k, v), removeItem: (k: string) => items.delete(k) })
})
afterEach(() => vi.unstubAllGlobals())

it('reminds in a week, then in a month, and never after the key is saved', () => {
  expect(isSpareKeyReminderDue('u', '2026-12-30')).toBe(false)
  startSpareKeyReminder('u', '2026-12-30')
  expect(isSpareKeyReminderDue('u', '2027-01-05')).toBe(false)
  expect(isSpareKeyReminderDue('u', '2027-01-06')).toBe(true)
  expect(isSpareKeyReminderDue('other', '2027-01-06')).toBe(false)
  postponeSpareKeyReminder('u', '2027-01-06')
  expect(isSpareKeyReminderDue('u', '2027-02-04')).toBe(false)
  expect(isSpareKeyReminderDue('u', '2027-02-05')).toBe(true)
  stopSpareKeyReminder('u')
  expect(isSpareKeyReminderDue('u', '2030-01-01')).toBe(false)
})
