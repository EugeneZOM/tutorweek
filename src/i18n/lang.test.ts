import { afterEach, describe, expect, it } from 'vitest'
import { buildDemoData } from '../data/demo'
import { eventsKey, needsSync } from '../data/googleCalendar'
import { calendarEvents } from '../domain/calendar'
import { formatDayLong, formatDuration, formatDayMedium, weekdayEvery } from '../domain/dates'
import { yearsWord } from '../domain/people'
import { lessonsWord } from '../ui/format'
import { pickLang, reasonLabel, roleLabel, setLang } from '.'

afterEach(() => setLang('uk'))

describe('language', () => {
  it('prefers the saved choice, then the device languages', () => {
    expect(pickLang('en', ['uk-UA'])).toBe('en')
    expect(pickLang(null, ['en-US', 'uk'])).toBe('uk')
    expect(pickLang(null, ['de-DE'])).toBe('en')
    expect(pickLang('xx', ['ru-RU'])).toBe('uk')
  })

  it('switches dates and plurals', () => {
    const plain = (texts: string[]) => texts.map((x) => x.replaceAll('\u00a0', ' '))
    expect(plain([formatDayLong('2026-11-16'), lessonsWord(5), yearsWord(2)])).toEqual(['понеділок, 16 листопада', '5 занять', '2 роки'])
    setLang('en')
    expect(plain([formatDayLong('2026-11-16'), lessonsWord(1), lessonsWord(5), yearsWord(2)])).toEqual(['Monday, 16 November', '1 lesson', '5 lessons', '2 years'])
    expect(plain([formatDuration(90)])).toEqual(['1.5 h'])
    expect(weekdayEvery(1)).toBe('every Monday')
  })

  it('keeps the language of a synced calendar when the screen one differs', () => {
    const data = buildDemoData('2026-11-13')
    data.breaks = [{ id: 'b', from: '2026-11-16', to: '2026-11-20', reason: 'Відпустка' }]
    const now = '2026-11-13T10:00'
    const syncedKey = eventsKey(calendarEvents(data, now))
    setLang('en')
    expect(calendarEvents(data, now).map((e) => e.title)).toEqual(['🏖️ My vacation'])
    // synced before the language was stored, so in Ukrainian
    expect(needsSync(data, now, { enabled: true, syncedOn: '2026-11-13', syncedKey })).toBe(false)
  })

  it('leaves custom roles as typed', () => {
    setLang('en')
    expect([roleLabel('Мама'), roleLabel('toString')]).toEqual(['Mum', 'toString'])
  })

  it('adds demo data in English, keeping roles and reasons in their stored form', () => {
    setLang('en')
    const demo = buildDemoData('2026-11-13')
    const roles = demo.students.flatMap((s) => s.contacts ?? []).map((c) => c.role)
    const reasons = demo.breaks.map((b) => b.reason!)
    expect(roles.map(roleLabel).concat(reasons.map(reasonLabel)).join()).not.toMatch(/\p{Script=Cyrillic}/u)
    const rest = JSON.stringify(demo, (key, value) => (key === 'role' || key === 'reason' ? undefined : value))
    expect(rest).not.toMatch(/\p{Script=Cyrillic}/u)
    expect(roles).toContain('Мама')
    expect(formatDayMedium('2026-11-16')).toBe('Mon, 16\u00a0November')
  })
})
