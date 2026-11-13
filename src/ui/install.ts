/** PWA install helpers: platform detection, "already installed" check, native install prompt. */

export type Platform = 'ios' | 'android' | 'mac' | 'windows'

export function detectPlatform(): Platform {
  const ua = navigator.userAgent
  // iPadOS reports itself as a Mac — tell it apart by touch support
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios'
  if (/Android/.test(ua)) return 'android'
  if (/Windows/.test(ua)) return 'windows'
  return 'mac'
}

export function detectBrowser(): 'safari' | 'chrome' | 'edge' | 'firefox' | 'samsung' | 'other' {
  const ua = navigator.userAgent
  if (/SamsungBrowser/.test(ua)) return 'samsung'
  if (/Edg\//.test(ua)) return 'edge'
  if (/Firefox|FxiOS/.test(ua)) return 'firefox'
  if (/Chrome|CriOS/.test(ua)) return 'chrome'
  if (/Safari/.test(ua)) return 'safari'
  return 'other'
}

/** Opened from the home screen / as an installed app. */
export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: BeforeInstallPromptEvent | null = null
const listeners = new Set<() => void>()

if (typeof window !== 'undefined') {
  // Chrome / Edge / Samsung fire this when the app can be installed with one tap
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as BeforeInstallPromptEvent
    listeners.forEach((l) => l())
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    listeners.forEach((l) => l())
  })
}

export function canPromptInstall() {
  return deferred !== null
}

export function onInstallAvailabilityChange(l: () => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** Shows the browser's own install dialog. Resolves true if the user accepted. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false
  const e = deferred
  await e.prompt()
  const { outcome } = await e.userChoice
  deferred = null
  listeners.forEach((l) => l())
  return outcome === 'accepted'
}

const BANNER_KEY = 'teacher-space:install-banner-dismissed'

export function bannerDismissed(): boolean {
  try {
    return localStorage.getItem(BANNER_KEY) === '1'
  } catch {
    return false
  }
}

export function dismissBanner() {
  try {
    localStorage.setItem(BANNER_KEY, '1')
  } catch {
    // ignore
  }
}
