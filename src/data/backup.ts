import { datePart, formatDuration, nowStr, timePart, today } from '../domain/dates'
import type { Ledger } from '../domain/ledger'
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
}

/** Validates a backup file. Throws a user-readable Ukrainian message on bad input. */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('Це не файл резервної копії (не вдалося прочитати JSON).')
  }
  const file = raw as Partial<BackupFile>
  if (!file || typeof file !== 'object' || ![APP, OLD_APP].includes(file.app as string) || typeof file.data !== 'object' || !file.data) {
    throw new Error('Цей файл не схожий на резервну копію застосунку «TutorWeek».')
  }
  const data = emptyData()
  const counts = {} as Record<CollectionName, number>
  for (const c of COLLECTIONS) {
    const list = (file.data as Partial<AppData>)[c] ?? []
    if (!Array.isArray(list) || list.some((d) => !d || typeof d !== 'object' || typeof (d as { id?: unknown }).id !== 'string')) {
      throw new Error(`Файл пошкоджений: неправильний розділ «${c}».`)
    }
    ;(data[c] as unknown[]) = list
    counts[c] = list.length
  }
  return { data, exportedAt: file.exportedAt, counts }
}

/** Writes every record from the backup. Records with the same id are replaced; others are kept. */
export async function restoreBackup(store: Store, data: AppData) {
  for (const c of COLLECTIONS) for (const doc of data[c]) await store.put(c, doc)
}

// ---------- CSV tables (Excel / Google Sheets) ----------

const STATUS_UA: Record<string, string> = {
  planned: 'заплановано',
  done: 'проведено',
  cancelled: 'скасовано',
  missed: 'пропуск',
  paused: 'канікули',
}
const KIND_UA: Record<string, string> = { money: 'оплата', package: 'пакет', refund: 'повернення' }

function csv(rows: (string | number | undefined)[][]): string {
  const cell = (v: string | number | undefined) => {
    const s = v === undefined ? '' : String(v)
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  // ";" separator + BOM: opens correctly in Excel with Ukrainian locale and in Google Sheets
  return '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n')
}

const num = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')

/** All lessons up to today (and planned ones up to the horizon) with payment state. */
export function lessonsCsv(data: AppData, ledger: Ledger): string {
  const subjects = new Map(data.subjects.map((s) => [s.id, s.name]))
  const rows: (string | number | undefined)[][] = [['Дата', 'Час', 'Учень', 'Предмет', 'Тривалість', 'Статус', 'Ціна, ₴', 'Не оплачено, ₴', 'Нотатка']]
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
      STATUS_UA[o.effectiveStatus] ?? o.effectiveStatus,
      num(o.price),
      alloc ? num(alloc.unpaid) : '',
      o.note,
    ])
  }
  return csv(rows)
}

export function paymentsCsv(data: AppData): string {
  const names = new Map(data.students.map((s) => [s.id, s.name]))
  const rows: (string | number | undefined)[][] = [['Дата', 'Учень', 'Тип', 'Сума, ₴', 'Занять у пакеті', 'Коментар']]
  for (const p of [...data.payments].sort((a, b) => a.date.localeCompare(b.date))) {
    rows.push([p.date, names.get(p.studentId), KIND_UA[p.kind], num(p.kind === 'refund' ? -p.amount : p.amount), p.lessonsCount, p.note])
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
export function lastBackupDate(): string | null {
  try {
    return localStorage.getItem(LAST_KEY)
  } catch {
    return null
  }
}
export function markBackupDone() {
  try {
    localStorage.setItem(LAST_KEY, today())
  } catch {
    // ignore
  }
}
