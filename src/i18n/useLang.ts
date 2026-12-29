import { useSyncExternalStore } from 'react'
import { getLang, subscribeLang } from '.'

/** Re-renders the caller, and so everything below it, when the language changes. */
export const useLang = () => useSyncExternalStore(subscribeLang, getLang)
