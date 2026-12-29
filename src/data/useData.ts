import { createContext, useContext } from 'react'
import type { Ledger } from '../domain/ledger'
import type { AppData } from '../domain/types'
import type { Store } from './store'

interface DataContextValue {
  data: AppData
  ledger: Ledger
  /** marks what is created while trying the app out as demo */
  store: Store
  /** writes records exactly as given: for backups and removing demo data */
  rawStore: Store
  now: string
}

export const Ctx = createContext<DataContextValue | null>(null)

export function useData() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useData outside DataProvider')
  return v
}
