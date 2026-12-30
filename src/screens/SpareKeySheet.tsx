import { t } from '../i18n'
import { Button, Sheet } from '../ui/kit'
import type { Encryption } from './EncryptionSection'
import { RecoveryCode } from './RecoveryCode'

export function SpareKeySheet({ encryption, onClose, onSaved }: { encryption: Encryption; onClose: () => void; onSaved?: () => void }) {
  return (
    <Sheet title={t.key.codeTitle} onClose={onClose}>
      {(close) => (
        <div className="space-y-4">
          <p className="text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">{t.key.codeText}</p>
          <RecoveryCode code={encryption.code} />
          <p className="text-sm leading-relaxed text-muted">{t.key.codeTip}</p>
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            onClick={() => {
              encryption.reminder.stop()
              // the sheet leaves with its animation first
              setTimeout(() => onSaved?.(), 250)
              close()
            }}
          >
            {t.key.codeSaved}
          </Button>
        </div>
      )}
    </Sheet>
  )
}
