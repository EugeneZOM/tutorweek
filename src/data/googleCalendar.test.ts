import { afterEach, describe, expect, it, vi } from 'vitest'
import { eventsKey, googleEventId, syncCalendar } from './googleCalendar'

const event = (id: string, title = 'Аня') => ({ id, title, start: '2026-01-05T16:00', end: '2026-01-05T17:00' })

/** Answers like Google Calendar and records the calls. */
function fakeGoogle(reply: (method: string, url: string) => { status?: number; body?: unknown }) {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string, init: { method: string }) => {
    const path = url.split('/calendar/v3/')[1].split('?')[0]
    calls.push(`${init.method} ${path}`)
    const { status = 200, body = {} } = reply(init.method, path)
    return { ok: status < 300, status, json: async () => body }
  })
  return calls
}

afterEach(() => vi.unstubAllGlobals())

describe('google calendar sync', () => {
  it('uses only characters Google allows in ids', () => {
    expect(googleEventId('s1_2026-01-05')).toMatch(/^[0-9a-f]+$/)
  })

  it('adds, updates, leaves and removes events', async () => {
    const remote = (id: string, title: string) => ({ id: googleEventId(id), extendedProperties: { private: { key: eventsKey([event(id, title)]) } } })
    const calls = fakeGoogle((method) => (method === 'GET' ? { body: { items: [remote('same', 'Аня'), remote('edit', 'Було'), remote('gone', 'Аня')] } } : {}))
    await syncCalendar('t', 'cal', [event('same'), event('edit'), event('new')])
    expect(calls).toEqual([
      'GET calendars/cal/events',
      `PUT calendars/cal/events/${googleEventId('edit')}`,
      'POST calendars/cal/events',
      `DELETE calendars/cal/events/${googleEventId('gone')}`,
    ])
  })

  it('creates a new calendar if the user deleted the old one, and revives a taken event id', async () => {
    const calls = fakeGoogle((method, path) => {
      if (method === 'GET') return { status: 404 }
      if (path === 'calendars') return { body: { id: 'fresh' } }
      return method === 'POST' ? { status: 409 } : {}
    })
    expect(await syncCalendar('t', 'old', [event('a')])).toBe('fresh')
    expect(calls.slice(1)).toEqual(['POST calendars', 'POST calendars/fresh/events', `PUT calendars/fresh/events/${googleEventId('a')}`])
  })
})
