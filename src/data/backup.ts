import { datePart, formatDuration, nowStr, timePart, today } from '../domain/dates'
import { t } from '../i18n'
import type { Ledger } from '../domain/ledger'
import { describeRecord, isValidRecord, type BrokenRecord } from '../domain/validate'
import type { AppData, CollectionName } from '../domain/types'
import { COLLECTIONS, emptyData, type Store } from './store'

const APP = 'tutorweek'
/** the app's former name: backups saved under it must still restore */
const OLD_APP = 'teacher-space'
const VERSION = 1

export interface BackupFile {
  app: typeof APP
  version: number
  exportedAt: string
  data: AppData
}

export function backupJson(data: AppData): string {
  const file: BackupFile = { app: APP, version: VERSION, exportedAt: nowStr(), data }
  return JSON.stringify(file, null, 2)
}

export interface ParsedBackup {
  data: AppData
  exportedAt?: string
  counts: Record<CollectionName, number>
  /** broken records that are left out of the restore */
  skipped: BrokenRecord[]
  /** how many sound records are left out because their student is */
  orphaned: number
}

/**
 * Validates a backup file. Throws a message for the user on bad input.
 * `knownStudents` are those already in the app: their records restore even if the file's copy of them is broken.
 */
export function parseBackup(text: string, knownStudents: ReadonlySet<string> = new Set()): ParsedBackup {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error(t.backup.notJson)
  }
  const file = raw as Partial<BackupFile>
  if (!file || typeof file !== 'object' || ![APP, OLD_APP].includes(file.app as string) || typeof file.data !== 'object' || !file.data) {
    throw new Error(t.backup.foreign)
  }
  const data = emptyData()
  const counts = {} as Record<CollectionName, number>
  const skipped: BrokenRecord[] = []
  for (const c of COLLECTIONS) {
    const list = (file.data as Partial<AppData>)[c] ?? []
    if (!Array.isArray(list)) throw new Error(t.backup.damaged)
    const good = (list as unknown[]).filter((d) => isValidRecord(c, d))
    skipped.push(...(list as unknown[]).filter((d) => !isValidRecord(c, d)).map((d) => describeRecord(c, d)))
    ;(data[c] as unknown[]) = good
    counts[c] = good.length
  }
  // payments of a student who does not get restored would be counted, yet nowhere to be seen or removed
  const there = new Set([...knownStudents, ...data.students.map((s) => s.id)])
  let orphaned = 0
  for (const c of COLLECTIONS) {
    const kept = (data[c] as { studentId?: string }[]).filter((d) => !d.studentId || there.has(d.studentId))
    orphaned += data[c].length - kept.length
    ;(data[c] as unknown[]) = kept
    counts[c] = kept.length
  }
  // nothing usable at all: better to say so than to "restore" an empty copy
  if (skipped.length > 0 && COLLECTIONS.every((c) => counts[c] === 0)) throw new Error(t.backup.damaged)
  return { data, exportedAt: file.exportedAt, counts, skipped, orphaned }
}

/** Writes every record from the backup. Records with the same id are replaced; others are kept. */
export async function restoreBackup(store: Store, data: AppData) {
  for (const c of COLLECTIONS) for (const doc of data[c]) await store.put(c, doc)
}

// ---------- CSV tables (Excel / Google Sheets) ----------

function csv(rows: (string | number | undefined)[][]): string {
  const cell = (v: string | number | undefined) => {
    const s = v === undefined ? '' : String(v)
    return s.includes(t.csv.separator) || /["\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  // BOM and the language's separator: opens correctly in Excel and in Google Sheets
  return '﻿' + rows.map((r) => r.map(cell).join(t.csv.separator)).join('\r\n')
}

const num = (n: number) => String(Math.round(n * 100) / 100).replace('.', t.csv.decimal)

/** All lessons up to today (and planned ones up to the horizon) with payment state. */
export function lessonsCsv(data: AppData, ledger: Ledger): string {
  const subjects = new Map(data.subjects.map((s) => [s.id, s.name]))
  const rows: (string | number | undefined)[][] = [t.csv.lessons]
  const all = [...ledger.byStudent.values()].flatMap((sl) => sl.occurrences.map((o) => ({ o, sl })))
  all.sort((a, b) => a.o.start.localeCompare(b.o.start))
  for (const { o, sl } of all) {
    const alloc = sl.balance.allocations.get(o.id)
    rows.push([
      datePart(o.start),
      timePart(o.start),
      sl.student.name,
      o.subjectId ? subjects.get(o.subjectId) : '',
      formatDuration(o.duration),
      t.csv.status[o.effectiveStatus],
      num(o.price),
      alloc ? num(alloc.unpaid) : '',
      o.note,
    ])
  }
  return csv(rows)
}

export function paymentsCsv(data: AppData): string {
  const names = new Map(data.students.map((s) => [s.id, s.name]))
  const rows: (string | number | undefined)[][] = [t.csv.payments]
  for (const p of [...data.payments].sort((a, b) => a.date.localeCompare(b.date))) {
    rows.push([p.date, names.get(p.studentId), t.csv.kind[p.kind], num(p.kind === 'refund' ? -p.amount : p.amount), p.lessonsCount, p.note])
  }
  return csv(rows)
}

// ---------- saving files ----------

/** Shares the file (iPhone: "Save to Files") or downloads it (computer). */
export async function saveFile(name: string, content: string, type: string) {
  const file = new File([content], name, { type })
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  const touch = navigator.maxTouchPoints > 0
  if (touch && nav.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name })
      return
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e
      // fall back to a download
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export const backupName = (ext: string, kind = 'backup') => `tutorweek-${kind}-${today()}.${ext}`

const LAST_KEY = 'tutorweek:last-backup'
/** Each account on this device has its own date; without accounts there is just one. */
let owner = ''
const lastKey = () => (owner ? `${LAST_KEY}:${owner}` : LAST_KEY)

/** From now on the date is this account's. One saved before accounts had their own goes to the first that signs in. */
export function setBackupOwner(uid: string) {
  owner = uid
  try {
    const old = localStorage.getItem(LAST_KEY)
    if (old && !localStorage.getItem(lastKey())) localStorage.setItem(lastKey(), old)
    localStorage.removeItem(LAST_KEY)
  } catch {
    // private mode: nothing is kept
  }
}
export function lastBackupDate(): string | null {
  try {
    return localStorage.getItem(lastKey())
  } catch {
    return null
  }
}
export function markBackupDone() {
  try {
    localStorage.setItem(lastKey(), today())
  } catch {
    // ignore
  }
}
/** For a deleted account. */
export function forgetBackupDate(uid: string) {
  try {
    localStorage.removeItem(LAST_KEY)
    localStorage.removeItem(`${LAST_KEY}:${uid}`)
  } catch {
    // nothing was stored
  }
}
