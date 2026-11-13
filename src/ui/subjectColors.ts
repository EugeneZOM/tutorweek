import type { Subject, SubjectColor } from '../domain/types'

/** Static class strings so Tailwind can see them. */
export const SUBJECT_COLORS: Record<SubjectColor, { dot: string; badge: string; chipOn: string }> = {
  indigo: { dot: 'bg-indigo-500', badge: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300', chipOn: 'bg-indigo-500 text-white shadow-indigo-500/30' },
  sky: { dot: 'bg-sky-500', badge: 'bg-sky-50 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300', chipOn: 'bg-sky-500 text-white shadow-sky-500/30' },
  emerald: { dot: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300', chipOn: 'bg-emerald-500 text-white shadow-emerald-500/30' },
  amber: { dot: 'bg-amber-500', badge: 'bg-amber-50 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300', chipOn: 'bg-amber-500 text-white shadow-amber-500/30' },
  rose: { dot: 'bg-rose-500', badge: 'bg-rose-50 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300', chipOn: 'bg-rose-500 text-white shadow-rose-500/30' },
  fuchsia: { dot: 'bg-fuchsia-500', badge: 'bg-fuchsia-50 text-fuchsia-700 dark:bg-fuchsia-950/70 dark:text-fuchsia-300', chipOn: 'bg-fuchsia-500 text-white shadow-fuchsia-500/30' },
  teal: { dot: 'bg-teal-500', badge: 'bg-teal-50 text-teal-700 dark:bg-teal-950/70 dark:text-teal-300', chipOn: 'bg-teal-500 text-white shadow-teal-500/30' },
  orange: { dot: 'bg-orange-500', badge: 'bg-orange-50 text-orange-700 dark:bg-orange-950/70 dark:text-orange-300', chipOn: 'bg-orange-500 text-white shadow-orange-500/30' },
}

export const COLOR_ORDER: SubjectColor[] = ['indigo', 'sky', 'emerald', 'amber', 'rose', 'fuchsia', 'teal', 'orange']

/** Next color not yet used by another subject. */
export function nextColor(subjects: Subject[]): SubjectColor {
  const used = new Set(subjects.map((s) => s.color))
  return COLOR_ORDER.find((c) => !used.has(c)) ?? COLOR_ORDER[subjects.length % COLOR_ORDER.length]
}

export const SUBJECT_SUGGESTIONS = ['Математика', 'Українська мова', 'Англійська мова', 'Історія', 'Фізика', 'Хімія', 'Біологія', 'Підготовка до школи']
