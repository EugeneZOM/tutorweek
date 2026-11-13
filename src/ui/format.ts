const money = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 })
export const fmtMoney = (n: number) => `${money.format(n)} ₴`

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

export function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}

export const lessonsWord = (n: number) => `${n} ${plural(n, 'заняття', 'заняття', 'занять')}`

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
  if (hour >= 5 && hour < 12) return 'Доброго ранку'
  if (hour >= 12 && hour < 18) return 'Добрий день'
  if (hour >= 18 && hour < 23) return 'Добрий вечір'
  return 'Доброї ночі'
}

// ---------- toasts ----------
export interface ToastItem {
  id: number
  text: string
  tone: 'success' | 'info'
  leaving?: boolean
}
type Listener = (items: ToastItem[]) => void
let toasts: ToastItem[] = []
const toastListeners = new Set<Listener>()
let toastSeq = 0

function emitToasts() {
  for (const l of toastListeners) l(toasts)
}

export function toast(text: string, tone: ToastItem['tone'] = 'success') {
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
  danger?: boolean
  resolve: (ok: boolean) => void
}
let confirmListener: ((r: ConfirmRequest | null) => void) | null = null

export function confirmAction(opts: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => {
    if (!confirmListener) return resolve(window.confirm(opts.title))
    confirmListener({ ...opts, resolve })
  })
}

export function setConfirmListener(l: ((r: ConfirmRequest | null) => void) | null) {
  confirmListener = l
}
