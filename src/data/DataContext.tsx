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
import { withTrialMark } from './demo'
import { onDataError } from './errors'
import { emptyData, type Store } from './store'
import { Ctx } from './useData'

/** Re-renders every minute so "past planned = done" stays current. */
function useNow() {
  const [now, setNow] = useState(nowStr)
  useEffect(() => {
    const t = setInterval(() => setNow(nowStr()), 60_000)
    return () => clearInterval(t)
  }, [])
  return now
}

export function DataProvider({ store: rawStore, onSignOut, children }: { store: Store; onSignOut?: () => void; children: ReactNode }) {
  const [data, setData] = useState<AppData | null>(null)
  const now = useNow()

  /** what was loaded last; undefined until then */
  const latest = useRef<AppData>(undefined)
  useEffect(
    () =>
      rawStore.subscribe((d) => {
        latest.current = d
        setData(d)
      }),
    [rawStore],
  )
  const store = useMemo<Store>(
    () => ({
      subscribe: (cb) => rawStore.subscribe(cb),
      put: (name, doc) => rawStore.put(name, withTrialMark(latest.current ?? emptyData(), name, doc)),
      remove: (name, id) => rawStore.remove(name, id),
    }),
    [rawStore],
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
      <Notices store={rawStore} stale={stale} sealed={sealed} />
    </>
  )
}

/** Apart from DataProvider so that CrashGuard catches a failing calculation too. */
function Provide({ data, store, rawStore, now, children }: { data: AppData; store: Store; rawStore: Store; now: string; children: ReactNode }) {
  const ledger = useMemo(() => buildLedger(data, now), [data, now])
  return <Ctx.Provider value={{ data, ledger, store, rawStore, now }}>{children}</Ctx.Provider>
}
