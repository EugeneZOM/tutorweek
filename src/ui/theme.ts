/** Theme preference: follow the device, or force light / dark. Stored per device. */
export type ThemePref = 'system' | 'light' | 'dark'

const KEY = 'teacher-space:theme'
const media = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    return 'system'
  }
}

/** Puts the `dark` class on <html> and syncs the browser bar color. */
export function applyTheme(pref: ThemePref = getThemePref()) {
  const dark = pref === 'dark' || (pref === 'system' && !!media?.matches)
  document.documentElement.classList.toggle('dark', dark)
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.removeAttribute('media')
    m.setAttribute('content', dark ? '#020617' : '#f1f5f9')
  })
}

export function setThemePref(pref: ThemePref) {
  try {
    if (pref === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, pref)
  } catch {
    // storage unavailable: still apply for this session
  }
  applyTheme(pref)
}

// keep "system" in sync when the device switches between light and dark
media?.addEventListener('change', () => {
  if (getThemePref() === 'system') applyTheme('system')
})
