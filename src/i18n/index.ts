import { en } from './en'
import { tidyAll } from './tidy'
import { uk, type Messages } from './uk'

export type Lang = 'uk' | 'en'
export type { Messages }

export const LANGUAGES: { value: Lang; label: string }[] = [
  { value: 'uk', label: 'Українська' },
  { value: 'en', label: 'English' },
]

/** For the screen only: what is stored or exported from the dictionary stays as written. */
const forScreen = (m: Messages): Messages => ({
  ...tidyAll(m),
  csv: m.csv,
  sample: m.sample,
  roles: m.roles,
  reasons: m.reasons,
  subjectSuggestions: m.subjectSuggestions,
})

const WRITTEN: Record<Lang, Messages> = { uk, en }
const DICTIONARIES: Record<Lang, Messages> = { uk: forScreen(uk), en: forScreen(en) }
const KEY = 'tutorweek:lang'

/**
 * The saved choice wins. Otherwise Ukrainian if the device lists Ukrainian (or Russian)
 * among its languages, English for everyone else.
 */
export function pickLang(saved: string | null, device: readonly string[]): Lang {
  if (saved === 'uk' || saved === 'en') return saved
  return device.some((l) => /^(uk|ru)\b/i.test(l)) ? 'uk' : 'en'
}

function initialLang(): Lang {
  // outside the browser (tests) there is nothing to detect
  if (typeof window === 'undefined') return 'uk'
  let saved: string | null = null
  try {
    saved = localStorage.getItem(KEY)
  } catch {
    // storage unavailable: go by the device
  }
  return pickLang(saved, navigator.languages ?? [navigator.language])
}

let lang = initialLang()
/** Texts in the current language. Read it while rendering: don't keep its values in module constants. */
export let t: Messages = DICTIONARIES[lang]

const listeners = new Set<() => void>()

export const getLang = () => lang

/** The texts of a particular language as written, for what leaves the app: the calendar and files. */
export const messages = (l: Lang) => WRITTEN[l]

/** Sets `lang` and the title of the page. */
export function applyLang() {
  if (typeof document === 'undefined') return
  document.documentElement.lang = lang
  document.title = t.pageTitle
}

export function setLang(next: Lang) {
  lang = next
  t = DICTIONARIES[next]
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // storage unavailable: still apply for this session
  }
  applyLang()
  for (const l of listeners) l()
}

/** Contact roles and break reasons are stored in Ukrainian; custom ones are shown as typed. */
/** `value` from a dictionary of stored values, or as is if it isn't there. */
export const translated = (names: Record<string, string>, value: string) => (Object.hasOwn(names, value) ? names[value] : value)
export const roleLabel = (role: string) => translated(t.roles, role)
export const reasonLabel = (reason: string) => translated(t.reasons, reason)

export function subscribeLang(l: () => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
