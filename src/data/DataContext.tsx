import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { nowStr } from '../domain/dates'
import { buildLedger } from '../domain/ledger'
import type { AppData } from '../domain/types'
import { planRepair } from '../domain/validate'
import { t } from '../i18n'
import { CrashGuard } from '../screens/CrashGuard'
import { Failure } from '../screens/Failure'
import { Notices } from '../screens/Notices'
import { Splash } from '../screens/Splash'
import { toast } from '../ui/format'
import { onDataError } from './errors'
import { onLostChanges, type LostChange } from './lostChanges'
import { settlingStore } from './settlingStore'
import type { Store } from './store'
import { Ctx } from './useData'

/** Re-renders every minute, and on return to the app, so "past planned = done" and today stay current. */
function useNow() {
  const [now, setNow] = useState(nowStr)
  useEffect(() => {
    const update = () => setNow(nowStr())
    const timer = setInterval(update, 60_000)
    // timers sleep in the background
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return now
}

export function DataProvider({ store: rawStore, onSignOut, children }: { store: Store; onSignOut?: () => void; children: ReactNode }) {
  const [data, setData] = useState<AppData | null>(null)
  const now = useNow()

  const store = useMemo(() => settlingStore(rawStore), [rawStore])
  /** what was loaded last; undefined until then */
  const latest = useRef<AppData>(undefined)
  useEffect(
    () =>
      store.subscribe((d) => {
        latest.current = d
        setData(d)
      }),
    [store],
  )

  const [loadFailed, setLoadFailed] = useState(false)
  const [stale, setStale] = useState(false)
  const [sealed, setSealed] = useState(false)
  useEffect(
    () =>
      onDataError((kind) => {
        // once the app is on screen it keeps working from what it has
        if (kind === 'load') {
          if (latest.current === undefined) setLoadFailed(true)
          else setStale(true)
        } else if (kind === 'decrypt') setSealed(true)
        else toast(kind === 'save' ? t.failure.saveFailed : t.failure.calendarFailed, 'error')
      }),
    [],
  )

  const [lost, setLost] = useState<LostChange[]>([])
  useEffect(() => onLostChanges((changes) => setLost((before) => [...before, ...changes])), [])

  if (!data) return loadFailed ? <Failure text={t.failure.loadText} onSignOut={onSignOut} /> : <Splash />
  return (
    <>
      <CrashGuard data={data} onSignOut={onSignOut} onRepair={() => {
          const plan = planRepair(data)
          for (const s of plan.repair) void rawStore.put('students', s)
          for (const r of plan.remove) void rawStore.remove(r.collection, r.id!)
        }}>
        <Provide data={data} store={store} rawStore={rawStore} now={now}>
          {children}
        </Provide>
      </CrashGuard>
      <Notices store={rawStore} data={data} stale={stale} sealed={sealed} lost={lost} onLostRead={() => setLost([])} />
    </>
  )
}

/** Apart from DataProvider so that CrashGuard catches a failing calculation too. */
function Provide({ data, store, rawStore, now, children }: { data: AppData; store: Store; rawStore: Store; now: string; children: ReactNode }) {
  const ledger = useMemo(() => buildLedger(data, now), [data, now])
  const [noteDrafts] = useState(() => new Map<string, string>())
  return <Ctx.Provider value={{ data, ledger, store, rawStore, now, noteDrafts }}>{children}</Ctx.Provider>
}
