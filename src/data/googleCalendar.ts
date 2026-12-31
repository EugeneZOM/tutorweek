import { calendarEvents, calendarWindow, type CalendarEvent } from '../domain/calendar'
import { addDays, parseDate, today } from '../domain/dates'
import type { AppData, DateStr, DateTimeStr, SubjectColor } from '../domain/types'
import { getLang, type Lang } from '../i18n'

/** The narrowest scope: only calendars this app creates, never the user's own events. */
export const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.app.created'

export interface CalendarSettings {
  enabled: boolean
  calendarId?: string
  /** `eventsKey` of what was sent last, to tell whether something changed since */
  syncedKey?: string
  /** the day of the last sync */
  syncedOn?: DateStr
  /** add the students' breaks to the calendar */
  studentBreaks?: boolean
  reminder?: number
  hideNames?: boolean
  /** the language of the titles in the calendar, the same for all of the account's devices */
  lang?: Lang
}

/** What the signed-in account provides (see CloudApp). */
export interface CalendarAccess {
  /** true while Google's access is still valid: syncing then needs no window */
  hasToken: () => boolean
  forgetToken: () => void
  /** may open a Google window, so call it straight from a tap unless `hasToken` */
  getToken: () => Promise<string>
  watch: (cb: (s: CalendarSettings) => void) => () => void
  save: (s: CalendarSettings) => void
}

export const eventsKey = (events: CalendarEvent[]) => JSON.stringify(events.map((e) => [e.id, e.title, e.start, e.end, e.reminder, e.color]))

/** The closest of Google's eleven event colors to each subject color. */
const GOOGLE_COLORS: Record<SubjectColor, string> = {
  indigo: '9',
  sky: '7',
  emerald: '10',
  amber: '5',
  rose: '11',
  fuchsia: '3',
  teal: '2',
  orange: '6',
}

/** Calendars synced before the language was stored are in Ukrainian. */
export const calendarLang = (s?: CalendarSettings | null): Lang => s?.lang ?? (s?.syncedKey ? 'uk' : getLang())

/** After this many days the far end of the calendar is noticeably short. */
const STALE_DAYS = 7

/**
 * Is it worth asking the user to tap "sync"? Compares what the last sync's window holds now
 * with what was sent, so a new day alone doesn't count as a change.
 */
export function needsSync(data: AppData, now: DateTimeStr, s: CalendarSettings) {
  if (!s.enabled) return false
  if (!s.syncedOn || addDays(s.syncedOn, STALE_DAYS) <= now.slice(0, 10)) return true
  const then = calendarEvents(data, `${s.syncedOn}T${now.slice(11)}`, { ...s, lang: calendarLang(s) })
  return eventsKey(then) !== s.syncedKey
}

/** Google event ids allow only a–v and 0–9, so the lesson id goes in as hex. */
export const googleEventId = (id: string) =>
  [...new TextEncoder().encode(id)].map((b) => b.toString(16).padStart(2, '0')).join('')

export class ApiError extends Error {
  readonly status: number
  constructor(status: number) {
    super(`Google Calendar: ${status}`)
    this.status = status
  }
}

async function api<T>(token: string, path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`https://www.googleapis.com/calendar/v3/${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) throw new ApiError(res.status)
  return (res.status === 204 ? undefined : await res.json()) as T
}

interface RemoteEvent {
  id: string
  start?: { date?: string; dateTime?: string }
  end?: { date?: string }
  extendedProperties?: { private?: { key?: string } }
}

function body(e: CalendarEvent) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  return {
    id: googleEventId(e.id),
    status: 'confirmed',
    summary: e.title,
    // all-day: Google's end date is exclusive, and there is nothing to remind about
    start: e.allDay ? { date: e.start } : { dateTime: `${e.start}:00`, timeZone },
    end: e.allDay ? { date: addDays(e.end, 1) } : { dateTime: `${e.end}:00`, timeZone },
    transparency: e.free ? 'transparent' : 'opaque',
    reminders: { useDefault: false, overrides: e.reminder ? [{ method: 'popup', minutes: e.reminder }] : [] },
    ...(e.color ? { colorId: GOOGLE_COLORS[e.color] } : {}),
    extendedProperties: { private: { key: eventsKey([e]) } },
  }
}

async function listEvents(token: string, calendar: string, since?: DateStr): Promise<RemoteEvent[]> {
  const { from, to } = calendarWindow(today(), since)
  const result: RemoteEvent[] = []
  let page: string | undefined
  do {
    const query = new URLSearchParams({
      timeMin: parseDate(`${from}T00:00`).toISOString(),
      timeMax: parseDate(`${to}T23:59`).toISOString(),
      singleEvents: 'true',
      maxResults: '2500',
      ...(page ? { pageToken: page } : {}),
    })
    const res = await api<{ items?: RemoteEvent[]; nextPageToken?: string }>(token, `${calendar}/events?${query}`)
    result.push(...(res.items ?? []))
    page = res.nextPageToken
  } while (page)
  return result
}

/**
 * Makes the app's Google calendar match `events` within the sync window: adds, updates and removes.
 * Older events stay as history. `events` and `since` must describe the same window.
 * Returns the calendar id (a new one if there was none or the user deleted it).
 */
export async function syncCalendar(
  token: string,
  calendarId: string | undefined,
  events: CalendarEvent[],
  since?: DateStr,
): Promise<string> {
  let id = calendarId
  let remote: RemoteEvent[] = []
  if (id) {
    try {
      remote = await listEvents(token, `calendars/${encodeURIComponent(id)}`, since)
    } catch (e) {
      if (!(e instanceof ApiError && (e.status === 404 || e.status === 410))) throw e
      id = undefined
    }
  }
  id ??= (await api<{ id: string }>(token, 'calendars', 'POST', { summary: 'TutorWeek' })).id
  const path = `calendars/${encodeURIComponent(id)}/events`
  const existing = new Map(remote.map((r) => [r.id, r.extendedProperties?.private?.key]))

  // one at a time: Google limits how fast events can be written
  for (const e of events) {
    const next = body(e)
    if (!existing.has(next.id)) {
      try {
        await api(token, path, 'POST', next)
      } catch (err) {
        // the id is taken by a deleted or moved-away event: bring it back
        if (!(err instanceof ApiError && err.status === 409)) throw err
        await api(token, `${path}/${next.id}`, 'PUT', next)
      }
    } else if (existing.get(next.id) !== next.extendedProperties.private.key) {
      await api(token, `${path}/${next.id}`, 'PUT', next)
    }
    existing.delete(next.id)
  }
  // Google also returns what only ends inside the window: that is history already
  const { from } = calendarWindow(today(), since)
  const history = new Set(
    remote.filter((r) => (r.start?.dateTime ? new Date(r.start.dateTime) < parseDate(`${from}T00:00`) : !!r.end?.date && r.end.date <= from)).map((r) => r.id),
  )
  for (const stale of existing.keys()) if (!history.has(stale)) await api(token, `${path}/${stale}`, 'DELETE')
  return id
}
