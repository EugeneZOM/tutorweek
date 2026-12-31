import { useRef, useState } from 'react'
import { useData } from '../data/useData'
import { chargedByRestore, planRestore, repricedByRestore, unchargedByRestore } from '../domain/restore'
import { COLLECTIONS } from '../data/store'
import type { AppData } from '../domain/types'
import { listLabels } from '../domain/validate'
import { chargeNote, repriceNote } from './confirmCharge'
import { backupJson, backupName, lastBackupDate, lessonsCsv, markBackupDone, parseBackup, paymentsCsv, restoreBackup, saveFile } from '../data/backup'
import { demoCount, removeDemoData } from '../data/demo'
import { daysUntil } from '../domain/people'
import { formatDayShort, today } from '../domain/dates'
import { t } from '../i18n'
import { Rich } from '../ui/Rich'
import { confirmAction, fmtMoney, lessonsWord, toast } from '../ui/format'
import { Button, Card, Section, Warning } from '../ui/kit'

export function BackupSection() {
  const { data, ledger, now, rawStore } = useData()
  const [last, setLast] = useState(lastBackupDate)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const age = last ? -daysUntil(today(), last) : null
  const hasData = data.students.length > 0

  const save = async (name: string, content: string, type: string, mark = false) => {
    setError(null)
    try {
      await saveFile(name, content, type)
      if (mark) {
        markBackupDone()
        setLast(today())
      }
      toast(mark ? t.backup.copySaved : t.backup.tableSaved)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError(t.common.fileSaveFailed)
    }
  }

  const restore = async (file: File) => {
    setError(null)
    try {
      const parsed = parseBackup(await file.text(), new Set(data.students.map((s) => s.id)))
      const c = parsed.counts
      // the demo data goes before anything is restored
      const real = Object.fromEntries(COLLECTIONS.map((k) => [k, (data[k] as { demo?: boolean }[]).filter((r) => !r.demo)])) as unknown as AppData
      const plan = planRestore(real, parsed.data, today())
      const charged = chargedByRestore(real, plan, now)
      const lost = unchargedByRestore(real, plan, now)
      const { dearer, cheaper } = repricedByRestore(real, plan, now)
      const ok = await confirmAction({
        title: t.backup.restoreTitle,
        message: [
          parsed.exportedAt && t.backup.copyFrom(`${formatDayShort(parsed.exportedAt.slice(0, 10))} ${parsed.exportedAt.slice(0, 4)}`),
          t.backup.summary(c.students, c.payments, c.notes),
          t.backup.merge,
          chargeNote(charged),
          // the debt is named once
          repriceNote(charged.debt > 0 ? { ...dearer, debt: 0 } : dearer),
          cheaper > 0 && t.charge.cheaper(fmtMoney(cheaper)),
          lost.count > 0 && t.backup.uncharged(lessonsWord(lost.count), fmtMoney(lost.amount)),
          parsed.skipped.length > 0 && t.backup.skipped(parsed.skipped.length, listLabels(parsed.skipped)),
          parsed.orphaned > 0 && t.backup.orphaned(parsed.orphaned),
          demoCount(data) > 0 && t.backup.demoRemoved,
        ]
          .filter(Boolean)
          .join(' '),
        confirmLabel: t.backup.restore,
      })
      if (!ok) return
      setBusy(true)
      if (demoCount(data) > 0) await removeDemoData(rawStore, data)
      await restoreBackup(rawStore, plan)
      toast(t.backup.restored)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section title={t.backup.title}>
      <Card className="space-y-3">
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {last ? <Rich text={t.backup.last(age === 0 ? t.backup.today : formatDayShort(last))} /> : t.backup.never} {t.backup.text}
        </p>
        {hasData && (age === null || age > 30) && <Warning>{t.backup.monthly}</Warning>}
        <Button variant="primary" className="w-full" disabled={!hasData || busy} onClick={() => save(backupName('json'), backupJson(data), 'application/json', true)}>
          {t.backup.saveAll}
        </Button>

        <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="text-[13px] font-semibold text-slate-600 dark:text-slate-300">{t.backup.tables}</div>
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" disabled={!hasData} onClick={() => save(backupName('csv', 'lessons'), lessonsCsv(data, ledger), 'text/csv')}>
              {t.backup.lessonsTable}
            </Button>
            <Button size="sm" disabled={data.payments.length === 0} onClick={() => save(backupName('csv', 'payments'), paymentsCsv(data), 'text/csv')}>
              {t.backup.paymentsTable}
            </Button>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
          <Button variant="ghost" size="sm" className="w-full" disabled={busy} onClick={() => fileRef.current?.click()}>
            {busy ? t.backup.restoring : t.backup.restoreFrom}
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void restore(f)
            }}
          />
        </div>
        {error && <p className="text-sm text-rose-700 dark:text-rose-400">{error}</p>}
      </Card>
    </Section>
  )
}
