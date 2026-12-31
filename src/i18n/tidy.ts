const NBSP = '\u00a0'

/**
 * Keeps together what reads as one: a one- or two-letter word with the next one, a number with its unit,
 * a year with its month, a dash, a dot between two parts or a particle with the word before it, "Google Drive". Such pieces are short, so they fit the narrowest screen.
 */
export function tidy(text: string): string {
  return text
    // these belong to the word before them
    .replace(/(\S) (?=(?:б|би|ж|же)(?!\p{L}))/gu, `$1${NBSP}`)
    .replace(/(?<![\p{L}\p{N}’'-])(?!(?:б|би|ж|же) )(\p{L}{1,2}) (?=[\p{L}\p{N}«“])/gu, `$1${NBSP}`)
    .replace(/(\p{N}) (?=\p{L}|₴)/gu, `$1${NBSP}`)
    .replace(/(\S) (?=[—–·] )/gu, `$1${NBSP}`)
    .replace(/(\p{L}) (?=\d{4}(?!\d))/gu, `$1${NBSP}`)
    .replace(/Google (?=Drive|Calendar)/g, `Google${NBSP}`)
}

/** `tidy` for a whole dictionary, texts made by its functions included. */
export function tidyAll<T>(value: T): T {
  if (typeof value === 'string') return tidy(value) as T
  if (typeof value === 'function') return ((...args: unknown[]) => tidyAll((value as unknown as (...args: unknown[]) => unknown)(...args))) as T
  if (Array.isArray(value)) return value.map(tidyAll) as T
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, tidyAll(v)])) as T
  return value
}

/** A name that stays on one line inside a text; a long one may still wrap, or it would stick out. */
export const whole = (name: string) => (name.length <= 20 ? name.replaceAll(' ', NBSP) : name)
