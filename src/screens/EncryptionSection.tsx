import { useState } from 'react'
import { deletionProblem } from '../data/accountDeletion'
import { t } from '../i18n'
import { toast } from '../ui/format'
import { Button, Card, Section } from '../ui/kit'
import { SpareKeySheet } from './SpareKeySheet'

export interface Encryption {
  code: string
  /** opens a Google window: call it straight from a tap */
  saveToDrive: () => Promise<void>
  /** about saving the spare key */
  reminder: { isDue: () => boolean; later: () => void; stop: () => void }
}

export function EncryptionSection({ encryption }: { encryption: Encryption }) {
  const [shown, setShown] = useState(false)
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    try {
      await encryption.saveToDrive()
      toast(t.key.driveSaved)
    } catch (e) {
      const code = (e as { code?: string }).code
      if (code === 'auth/popup-closed-by-user') toast(t.key.windowClosed, 'error')
      else if (code !== 'auth/cancelled-popup-request') {
        toast(deletionProblem(e) === 'window' ? t.key.windowBlocked : t.key.driveSaveFailed, 'error')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section title={`🔒 ${t.key.section}`}>
      <Card className="space-y-3">
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{t.key.sectionText}</p>
        <dl className="space-y-2.5 text-sm leading-relaxed">
          {t.key.help.map(({ q, a }) => (
            <div key={q}>
              <dt className="font-semibold">{q}</dt>
              <dd className="text-muted">{a}</dd>
            </div>
          ))}
        </dl>
        <Button className="w-full" onClick={() => setShown(true)}>
          {t.key.showCode}
        </Button>
        <Button variant="ghost" size="sm" className="w-full" disabled={busy} onClick={() => void save()}>
          {t.key.saveToDrive}
        </Button>
      </Card>
      {shown && <SpareKeySheet encryption={encryption} onClose={() => setShown(false)} />}
    </Section>
  )
}
