import { useState } from 'react'
import { t } from '../i18n'
import { toast } from '../ui/format'
import { Button, Card, Section, Sheet, Warning } from '../ui/kit'
import { RecoveryCode } from './RecoveryCode'

export interface Encryption {
  code: string
  /** opens a Google window: call it straight from a tap */
  saveToDrive: () => Promise<void>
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
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') toast(t.key.driveSaveFailed, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section title={`🔒 ${t.key.section}`}>
      <Card className="space-y-3">
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{t.key.sectionText}</p>
        <Button className="w-full" onClick={() => setShown(true)}>
          {t.key.showCode}
        </Button>
        <Button className="w-full" disabled={busy} onClick={() => void save()}>
          {t.key.saveToDrive}
        </Button>
      </Card>
      {shown && (
        <Sheet title={t.key.codeTitle} onClose={() => setShown(false)}>
          <div className="space-y-4">
            <RecoveryCode code={encryption.code} />
            <Warning>{t.key.codeWarning}</Warning>
          </div>
        </Sheet>
      )}
    </Section>
  )
}
