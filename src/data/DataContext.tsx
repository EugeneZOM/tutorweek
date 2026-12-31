import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { nowStr, today } from '../domain/dates'
import { buildLedger } from '../domain/ledger'
import { settledStarts } from '../domain/occurrences'
import type { AppData, CollectionName, Schedule } from '../domain/types'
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
  const store = useMemo<Store>(() => {
    /** Before any change: it must not move a start that is only implied. Returns that of the record being changed. */
    const settleStarts = (name: CollectionName, id: string) => {
      const settled = settledStarts(latest.current ?? emptyData(), today())
      for (const s of settled) if (name !== 'schedules' || s.id !== id) void rawStore.put('schedules', s)
      return name === 'schedules' ? settled.find((s) => s.id === id)?.from : undefined
    }
    return {
      subscribe: (cb) => rawStore.subscribe(cb),
      put: (name, doc) => {
        const start = settleStarts(name, doc.id)
        return rawStore.put(name, withTrialMark(latest.current ?? emptyData(), name, start && !(doc as Partial<Schedule>).from ? { ...doc, from: start } : doc))
      },
      remove: (name, id) => {
        settleStarts(name, id)
        return rawStore.remove(name, id)
      },
    }
  }, [rawStore])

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
  const [noteDrafts] = useState(() => new Map<string, string>())
  return <Ctx.Provider value={{ data, ledger, store, rawStore, now, noteDrafts }}>{children}</Ctx.Provider>
}
