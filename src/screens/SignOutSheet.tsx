import { useState } from 'react'
import { t } from '../i18n'
import { Button, Sheet } from '../ui/kit'
import { RecoveryCode } from './RecoveryCode'

/** Before the key leaves this device: it may be the only place that has it. */
export function SignOutSheet({ code, onSignOut, onClose }: { code: string; onSignOut: () => Promise<void>; onClose: () => void }) {
  const [shown, setShown] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <Sheet title={t.settings.signOutTitle} onClose={onClose}>
      {(close) => (
        <div className="space-y-4">
          <p className="text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">{t.settings.signOutText}</p>
          {shown ? (
            <RecoveryCode code={code} />
          ) : (
            <Button className="w-full" onClick={() => setShown(true)}>
              {t.key.showCode}
            </Button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button disabled={busy} onClick={close}>
              {t.settings.staySignedIn}
            </Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => {
                setBusy(true)
                void onSignOut().finally(() => setBusy(false))
              }}
            >
              {busy ? t.key.wait : t.settings.signOutConfirm}
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  )
}
