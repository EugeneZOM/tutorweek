import { addDays } from '../domain/dates'
import type { DateStr } from '../domain/types'

/**
 * When to suggest saving the spare key (the recovery code). Only the device where the key was created asks:
 * it is the one that never showed the code.
 */
const KEY = 'tutorweek:spare-key:'
const FIRST_DAYS = 7
const LATER_DAYS = 30

function setDate(uid: string, date: DateStr | null) {
  try {
    if (date) localStorage.setItem(KEY + uid, date)
    else localStorage.removeItem(KEY + uid)
  } catch {
    // private mode: no reminder
  }
}

export const startSpareKeyReminder = (uid: string, today: DateStr) => setDate(uid, addDays(today, FIRST_DAYS))
export const postponeSpareKeyReminder = (uid: string, today: DateStr) => setDate(uid, addDays(today, LATER_DAYS))
export const stopSpareKeyReminder = (uid: string) => setDate(uid, null)

export function isSpareKeyReminderDue(uid: string, today: DateStr) {
  try {
    const date = localStorage.getItem(KEY + uid)
    return date !== null && date <= today
  } catch {
    return false
  }
}
