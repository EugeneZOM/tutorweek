import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { nowStr } from '../domain/dates'
import { buildLedger } from '../domain/ledger'
import type { AppData } from '../domain/types'
import type { Store } from './store'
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

export function DataProvider({ store, children }: { store: Store; children: ReactNode }) {
  const [data, setData] = useState<AppData | null>(null)
  const now = useNow()

  useEffect(() => store.subscribe(setData), [store])

  const ledger = useMemo(() => (data ? buildLedger(data, now) : null), [data, now])

  if (!data || !ledger) {
    return (
      <div className="flex h-dvh items-center justify-center">
        <img src="/icon-192.png" alt="" className="h-16 w-16 animate-pulse rounded-[18px]" />
      </div>
    )
  }
  return <Ctx.Provider value={{ data, ledger, store, now }}>{children}</Ctx.Provider>
}
