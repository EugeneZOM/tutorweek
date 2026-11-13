import { registerSW } from 'virtual:pwa-register'

/**
 * Keeps the installed app up to date.
 *
 * iOS often resumes a home-screen app without reloading it, so the browser never checks for a new
 * version on its own. We check when the app comes back to the foreground, when the network returns
 * and hourly while it stays open. A downloaded update waits until the user taps "Оновити".
 */

const CHECK_EVERY_MS = 60 * 60 * 1000
const MIN_GAP_MS = 60 * 1000
const UPDATED_FLAG = 'teacher-space:just-updated'

let needRefresh = false
let registration: ServiceWorkerRegistration | undefined
let lastCheck = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

let updateSW: ((reload?: boolean) => Promise<void>) | undefined

export function initPwa() {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return
  updateSW = registerSW({
    onNeedRefresh() {
      needRefresh = true
      emit()
    },
    onRegisteredSW(_url, r) {
      registration = r
      setInterval(() => void checkForUpdate(), CHECK_EVERY_MS)
    },
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkForUpdate()
  })
  window.addEventListener('online', () => void checkForUpdate())
}

/** Asks the server for a new version. Returns true if one is waiting. */
export async function checkForUpdate(force = false): Promise<boolean> {
  if (!registration || !navigator.onLine) return needRefresh
  const now = Date.now()
  if (!force && now - lastCheck < MIN_GAP_MS) return needRefresh
  lastCheck = now
  try {
    await registration.update()
  } catch {
    // offline or server unreachable — try again later
  }
  // a found update reports itself through onNeedRefresh once installed
  return needRefresh || !!registration.installing || !!registration.waiting
}

export function isUpdateReady() {
  return needRefresh
}

export function onUpdateReady(l: () => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** Activates the waiting version and reloads the page. */
export async function applyUpdate() {
  try {
    sessionStorage.setItem(UPDATED_FLAG, '1')
  } catch {
    // ignore
  }
  // normally the waiting worker takes over and the page reloads itself;
  // if no worker was waiting (it activated on its own), just reload
  setTimeout(() => window.location.reload(), 1500)
  await updateSW?.(true)
}

/** True once right after an update-reload (to say "updated"). */
export function consumeJustUpdated(): boolean {
  try {
    const v = sessionStorage.getItem(UPDATED_FLAG) === '1'
    sessionStorage.removeItem(UPDATED_FLAG)
    return v
  } catch {
    return false
  }
}

/** "14.11.2026, 01:30" — when this version was built. */
export function buildLabel(): string {
  const d = new Date(__BUILD_TIME__)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
