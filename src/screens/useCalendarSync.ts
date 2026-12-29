import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, calendarLang, eventsKey, needsSync, syncCalendar, type CalendarAccess, type CalendarSettings } from '../data/googleCalendar'
import { useData } from '../data/useData'
import { DEFAULT_REMINDER, calendarEvents, type CalendarOptions } from '../domain/calendar'
import { today } from '../domain/dates'
import { getLang, t } from '../i18n'
import { toast } from '../ui/format'

/** wait for a series of edits to end before sending them */
const AUTO_DELAY_MS = 3000

/** State of the Google Calendar sync. Call once: it also syncs on its own while access lasts. */
export function useCalendarSync(access?: CalendarAccess) {
  const { data, now } = useData()
  const [settings, setSettings] = useState<CalendarSettings | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // without an account (local mode) the choices last while the app is open
  const [local, setLocal] = useState<CalendarOptions>({})
  const chosen: CalendarOptions = access ? (settings ?? {}) : local
  const { studentBreaks = false, hideNames = false, reminder = DEFAULT_REMINDER } = chosen
  // the .ics file follows the language on screen, so a switch must rebuild its events
  const lang = getLang()
  const options = useMemo(() => ({ studentBreaks, hideNames, reminder, lang }), [studentBreaks, hideNames, reminder, lang])
  const events = useMemo(() => calendarEvents(data, now, options), [data, now, options])
  // Google's copy keeps its own language until the next tap: devices may differ
  const googleLang = calendarLang(settings)
  const synced = useMemo(() => calendarEvents(data, now, { ...options, lang: googleLang }), [data, now, options, googleLang])
  const enabled = !!settings?.enabled
  const changed = enabled && needsSync(data, now, settings)
  const running = useRef(false)
  /** what failed last time on its own: not retried until something changes */
  const failed = useRef<string | null>(null)

  useEffect(() => access?.watch(setSettings), [access])

  const sync = useCallback(
    async (auto = false) => {
      if (!access || running.current) return
      running.current = true
      setError(null)
      setBusy(true)
      const written = auto ? { ...options, lang: googleLang } : options
      const key = eventsKey(calendarEvents(data, now, written))
      try {
        const token = await access.getToken()
        const since = settings?.syncedOn
        const calendarId = await syncCalendar(token, settings?.calendarId, calendarEvents(data, now, { ...written, since }), since)
        access.save({ ...settings, enabled: true, calendarId, syncedKey: key, syncedOn: today(), lang: written.lang })
        failed.current = null
        if (!auto) toast(t.calendar.updated)
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) access.forgetToken()
        const code = (e as { code?: string }).code
        if (auto) failed.current = key
        else if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
          setError(t.calendar.failed)
        }
      } finally {
        running.current = false
        setBusy(false)
      }
    },
    [access, data, now, settings, options, googleLang],
  )

  const key = eventsKey(synced)
  const pending = enabled && settings.syncedKey !== key
  const latest = useRef(sync)
  useEffect(() => {
    latest.current = sync
  }, [sync])

  // on opening, after edits and when the internet is back — only if no Google window is needed
  useEffect(() => {
    if (!pending || busy || !access) return
    const run = () => {
      if (navigator.onLine && access.hasToken() && failed.current !== key) void latest.current(true)
    }
    const timer = setTimeout(run, AUTO_DELAY_MS)
    window.addEventListener('online', run)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('online', run)
    }
  }, [access, pending, busy, key])

  return {
    access,
    settings,
    events,
    busy,
    error,
    setError,
    enabled,
    changed,
    /** changes that only a tap can send */
    needsTap: changed && !!access && !access.hasToken(),
    options,
    setOptions: (patch: CalendarOptions) => (access ? access.save({ ...settings!, ...patch }) : setLocal({ ...local, ...patch })),
    sync,
  }
}

export type CalendarSync = ReturnType<typeof useCalendarSync>
