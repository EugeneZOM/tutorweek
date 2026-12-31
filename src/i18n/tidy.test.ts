import { describe, expect, it } from 'vitest'
import { setLang, t } from '.'
import { tidy, whole } from './tidy'

const onScreen = (lang: 'uk' | 'en') => {
  setLang(lang)
  return t
}

const shown = (text: string) => text.replaceAll('\u00a0', '_')

describe('unbreakable spaces', () => {
  it('keep short words, units and dashes with their neighbours', () => {
    expect(shown(tidy('події у зовнішньому календарі'))).toBe('події у_зовнішньому календарі')
    expect(shown(tidy('Тривалість 20 хв — це 100 ₴'))).toBe('Тривалість 20_хв_— це_100_₴')
    expect(shown(tidy('хоча б раз на місяць'))).toBe('хоча_б раз на_місяць')
    expect(shown(tidy('ключ на Google Drive'))).toBe('ключ на_Google_Drive')
    expect(shown(tidy('2 грудня 2026 · 12 років'))).toBe('2_грудня_2026_· 12_років')
    expect(shown(tidy('Save it to a file'))).toBe('Save it_to_a_file')
  })
  it('are not put after the end of a longer word', () => {
    expect(shown(tidy('Дані учнів’я зникли'))).toBe('Дані учнів’я зникли')
  })
  it('hold short names only', () => {
    expect(shown(whole('Петрик Іваненко'))).toBe('Петрик_Іваненко')
    expect(whole('Олександра-Марія Нечуй-Левицька')).toContain(' ')
  })
  it('stay out of what is stored or exported', () => {
    for (const lang of ['uk', 'en'] as const) {
      const { csv, sample, roles, reasons, subjectSuggestions } = onScreen(lang)
      expect(JSON.stringify([csv, sample, roles, reasons, subjectSuggestions])).not.toContain('\u00a0')
    }
  })
  it('never make a piece too long for a narrow phone', () => {
    const longest = (value: unknown): string[] =>
      typeof value === 'string' ? value.split(/[ \n]/) : value && typeof value === 'object' ? Object.values(value).flatMap(longest) : []
    for (const lang of ['uk', 'en'] as const) expect(longest(onScreen(lang)).filter((x) => x.length > 34 && x.includes('\u00a0'))).toEqual([])
  })
})
