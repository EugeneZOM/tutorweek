import { useRef, useState } from 'react'
import { useData } from '../data/useData'
import { backupJson, backupName, lastBackupDate, lessonsCsv, markBackupDone, parseBackup, paymentsCsv, restoreBackup, saveFile } from '../data/backup'
import { demoCount, removeDemoData } from '../data/demo'
import { daysUntil } from '../domain/people'
import { formatDayShort, today } from '../domain/dates'
import { confirmAction, toast } from '../ui/format'
import { Button, Card, Section, Warning } from '../ui/kit'

export function BackupSection() {
  const { data, ledger, rawStore } = useData()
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
      toast(mark ? 'Копію збережено' : 'Таблицю збережено')
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError('Не вдалося зберегти файл.')
    }
  }

  const restore = async (file: File) => {
    setError(null)
    try {
      const parsed = parseBackup(await file.text())
      const c = parsed.counts
      const ok = await confirmAction({
        title: 'Відновити з копії?',
        message:
          `${parsed.exportedAt ? `Копія від ${formatDayShort(parsed.exportedAt.slice(0, 10))} ${parsed.exportedAt.slice(0, 4)}. ` : ''}` +
          `Учнів: ${c.students}, оплат: ${c.payments}, змінених занять: ${c.lessons}, нотаток: ${c.notes}. ` +
          'Записи з копії замінять такі самі в застосунку, решта даних залишиться.' +
          (demoCount(data) > 0 ? ' Тестові дані буде видалено.' : ''),
        confirmLabel: 'Відновити',
      })
      if (!ok) return
      setBusy(true)
      if (demoCount(data) > 0) await removeDemoData(rawStore, data)
      await restoreBackup(rawStore, parsed.data)
      toast('Дані відновлено з копії')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section title="Резервна копія">
      <Card className="space-y-3">
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {last ? (
            <>
              Остання копія: <b>{age === 0 ? 'сьогодні' : formatDayShort(last)}</b>.
            </>
          ) : (
            'Копію ще не робили.'
          )}{' '}
          Збережіть файл з усіма даними — на телефон, у «Файли», iCloud чи Google Drive. З нього все можна відновити.
        </p>
        {hasData && (age === null || age > 30) && <Warning>Варто зберігати копію хоча б раз на місяць.</Warning>}
        <Button variant="primary" className="w-full" disabled={!hasData || busy} onClick={() => save(backupName('json'), backupJson(data), 'application/json', true)}>
          💾 Зберегти копію всіх даних
        </Button>

        <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="text-[13px] font-semibold text-slate-600 dark:text-slate-300">Таблиці для Excel чи Google Sheets</div>
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" disabled={!hasData} onClick={() => save(backupName('csv', 'lessons'), lessonsCsv(data, ledger), 'text/csv')}>
              📅 Заняття
            </Button>
            <Button size="sm" disabled={data.payments.length === 0} onClick={() => save(backupName('csv', 'payments'), paymentsCsv(data), 'text/csv')}>
              💳 Оплати
            </Button>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
          <Button variant="ghost" size="sm" className="w-full" disabled={busy} onClick={() => fileRef.current?.click()}>
            {busy ? 'Відновлюю…' : '↩ Відновити з копії…'}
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
        {error && <p className="text-sm text-rose-600">{error}</p>}
      </Card>
    </Section>
  )
}
