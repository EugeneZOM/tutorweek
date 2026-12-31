import { t } from '../i18n'

const moneyFormats = new Map<string, Intl.NumberFormat>()
export function fmtMoney(n: number) {
  let f = moneyFormats.get(t.locale)
  if (!f) moneyFormats.set(t.locale, (f = new Intl.NumberFormat(t.locale, { maximumFractionDigits: 2 })))
  return `${f.format(n)}\u00a0₴`
}

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

export const lessonsWord = (n: number) => t.common.lessons(n)

const AVATAR_COLORS = [
  'from-indigo-400 to-violet-500',
  'from-sky-400 to-blue-500',
  'from-emerald-400 to-teal-500',
  'from-amber-400 to-orange-500',
  'from-rose-400 to-pink-500',
  'from-fuchsia-400 to-purple-500',
  'from-cyan-400 to-sky-500',
  'from-lime-400 to-green-500',
]

export function avatarColor(seed: string) {
  let h = 0
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return AVATAR_COLORS[h % AVATAR_COLORS.length]
}

export function initials(name: string) {
  const parts = name
    .replace(/\(.*?\)/g, '')
    .split(/[\s,]+/)
    .filter((w) => /^\p{L}/u.test(w))
  // second initial only from a capitalised word: "Петрик, 5 клас" → "П", "Олена Коваль" → "ОК"
  const second = parts[1] && /^\p{Lu}/u.test(parts[1]) ? parts[1][0] : ''
  return ((parts[0]?.[0] ?? '') + second).toUpperCase() || '?'
}

export function greeting(hour: number) {
  if (hour >= 5 && hour < 12) return t.greeting.morning
  if (hour >= 12 && hour < 18) return t.greeting.day
  if (hour >= 18 && hour < 23) return t.greeting.evening
  return t.greeting.night
}

// ---------- toasts ----------
export interface ToastItem {
  id: number
  text: string
  tone: 'success' | 'info' | 'error'
  leaving?: boolean
}
type Listener = (items: ToastItem[]) => void
let toasts: ToastItem[] = []
const toastListeners = new Set<Listener>()
let toastSeq = 0

function emitToasts() {
  for (const l of toastListeners) l(toasts)
}

let failedAt = 0

export function toast(text: string, tone: ToastItem['tone'] = 'success') {
  if (tone === 'error') {
    failedAt = Date.now()
    // one message however many writes failed at once
    if (toasts.some((t) => t.text === text && !t.leaving)) return
  } else if (tone === 'success' && Date.now() - failedAt < 500) {
    return // "saved!" right after "could not save" would contradict it
  }
  const id = ++toastSeq
  toasts = [...toasts.filter((t) => !t.leaving).slice(-1), { id, text, tone }]
  emitToasts()
  setTimeout(() => {
    toasts = toasts.map((t) => (t.id === id ? { ...t, leaving: true } : t))
    emitToasts()
    setTimeout(() => {
      toasts = toasts.filter((t) => t.id !== id)
      emitToasts()
    }, 260)
  }, 2400)
}

export function subscribeToasts(l: Listener) {
  toastListeners.add(l)
  l(toasts)
  return () => {
    toastListeners.delete(l)
  }
}

// ---------- confirm dialog ----------
export interface ConfirmRequest {
  title: string
  message?: string
  confirmLabel: string
  /** "No" by default, which fits only a question */
  cancelLabel?: string
  danger?: boolean
  resolve: (ok: boolean) => void
}
let confirmListener: ((r: ConfirmRequest | null) => void) | null = null

export function confirmAction(opts: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => {
    if (!confirmListener) return resolve(window.confirm([opts.title, opts.message].filter(Boolean).join('\n\n')))
    confirmListener({ ...opts, resolve })
  })
}

export function setConfirmListener(l: ((r: ConfirmRequest | null) => void) | null) {
  confirmListener = l
}

/** Thousands grouped by one kind of separator: "1,500", "1.500", "12.500,50". */
const GROUPED = /^[1-9]\d{0,2}([.,])\d{3}(?:\1\d{3})*/

/**
 * What an amount field keeps of the typed text: digits with at most two decimals, or grouped thousands.
 * Money has no third decimal, so a separator followed by three digits groups thousands.
 */
export function amountText(raw: string): string {
  const v = raw.replace(/[^\d.,]/g, '')
  const grouped = GROUPED.exec(v)
  // after the groups come decimals, or the start of the next group while it is being typed
  if (grouped) return grouped[0] + (/^[.,]\d{0,2}/.exec(v.slice(grouped[0].length))?.[0] ?? '')
  return /^\d*(?:[.,]\d{0,2})?/.exec(v)![0]
}

/** The number an amount field's text stands for. */
export function amountValue(text: string): string {
  const grouped = GROUPED.exec(text)
  const whole = grouped ? grouped[0].replace(/[.,]/g, '') + text.slice(grouped[0].length) : text
  return whole.replace(',', '.')
}
