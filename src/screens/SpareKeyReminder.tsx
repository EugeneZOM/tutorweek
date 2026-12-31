import { useState } from 'react'
import { useData } from '../data/useData'
import { t } from '../i18n'
import { Button, Card } from '../ui/kit'
import type { Encryption } from './EncryptionSection'
import { SpareKeySheet } from './SpareKeySheet'

/** Suggests saving the spare key once the tutor has settled in, never on the first day. */
export function SpareKeyReminder({ encryption }: { encryption: Encryption }) {
  const { data } = useData()
  const [hidden, setHidden] = useState(() => !encryption.reminder.isDue())
  const [open, setOpen] = useState(false)
  // nothing to lose yet
  if (hidden || !data.students.some((s) => !s.demo)) return null
  return (
    <>
      <Card className="space-y-3">
        <p className="text-sm leading-relaxed">
          🔑 <b>{t.key.remindTitle}</b> {t.key.remindText}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Button
            size="sm"
            onClick={() => {
              encryption.reminder.later()
              setHidden(true)
            }}
          >
            {t.failure.later}
          </Button>
          <Button variant="primary" size="sm" onClick={() => setOpen(true)}>
            {t.key.remindShow}
          </Button>
        </div>
      </Card>
      {open && <SpareKeySheet encryption={encryption} onClose={() => setOpen(false)} onSaved={() => setHidden(true)} />}
    </>
  )
}
