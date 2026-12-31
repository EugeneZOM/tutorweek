import { useEffect, useState, useSyncExternalStore } from 'react'
import { useData } from '../data/useData'
import { t } from '../i18n'
import { Card, Fold } from '../ui/kit'
import { PlaneScene } from '../ui/scenes'

const watchConnection = (cb: () => void) => {
  window.addEventListener('online', cb)
  window.addEventListener('offline', cb)
  return () => {
    window.removeEventListener('online', cb)
    window.removeEventListener('offline', cb)
  }
}

/** a break shorter than this is not worth a word */
const NOTICED_MS = 1500
const FLIGHT_MS = 2400

/** Without internet: the changes wait on the device; the plane takes off once they are sent. */
export function OfflineNote() {
  const { rawStore } = useData()
  const online = useSyncExternalStore(watchConnection, () => navigator.onLine)
  const [unsent, setUnsent] = useState(0)
  /** something has waited for the connection */
  const [waited, setWaited] = useState(false)
  const [phase, setPhase] = useState<'none' | 'offline' | 'sent' | 'leaving'>('none')

  useEffect(() => rawStore.watchUnsent?.(setUnsent), [rawStore])
  useEffect(() => {
    if (online) return
    const timer = setTimeout(() => setPhase('offline'), NOTICED_MS)
    return () => clearTimeout(timer)
  }, [online])
  useEffect(() => {
    if (phase !== 'sent') return
    const timer = setTimeout(() => setPhase('leaving'), FLIGHT_MS)
    return () => clearTimeout(timer)
  }, [phase])

  if (phase === 'offline' && unsent > 0 && !waited) setWaited(true)
  if (phase === 'offline' && online && unsent === 0) {
    setPhase(waited ? 'sent' : 'leaving')
    setWaited(false)
  }

  // local mode has nothing to send
  if (!rawStore.watchUnsent) return null
  const sent = phase === 'sent' || phase === 'leaving'
  return (
    <Fold open={phase === 'offline' || phase === 'sent'}>
      <div className="pb-4">
        <Card className="flex items-center gap-3 overflow-hidden py-2.5!">
          <div className="w-20 shrink-0">
            <PlaneScene flying={sent} />
          </div>
          <div className="min-w-0" role="status">
            <div className="font-semibold">{sent ? t.offline.back : online ? t.offline.sending : t.offline.title}</div>
            {!sent && !online && <div className="mt-0.5 text-sm leading-snug text-muted">{unsent > 0 ? t.offline.waiting : t.offline.text}</div>}
          </div>
        </Card>
      </div>
    </Fold>
  )
}
