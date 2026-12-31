import { describe, expect, it } from 'vitest'
import { keepGone, rowsOf } from './rows'

const list = (ids: string) => [...ids].map((id) => ({ id }))
const show = (rows: ReturnType<typeof rowsOf<{ id: string }>>) => rows.map((x) => (x.out ? `(${x.item.id})` : x.item.id)).join('')

describe('rows on their way out', () => {
  it('stay where they were', () => {
    expect(show(keepGone(rowsOf(list('abcd')), list('acd')))).toBe('a(b)cd')
    expect(show(keepGone(rowsOf(list('abcd')), list('bcd')))).toBe('(a)bcd')
    expect(show(keepGone(rowsOf(list('abcd')), list('ad')))).toBe('a(b)(c)d')
  })
  it('stay when the list becomes empty', () => {
    expect(show(keepGone(rowsOf(list('a')), []))).toBe('(a)')
  })
  it('stay when another one goes before they are out', () => {
    expect(show(keepGone(keepGone(rowsOf(list('abc')), list('ac')), list('c')))).toBe('(a)(b)c')
  })
  it('are not shown twice when the record comes back', () => {
    expect(show(keepGone(keepGone(rowsOf(list('abc')), list('ac')), list('abc')))).toBe('abc')
  })
  it('are dropped when it is another list', () => {
    expect(show(keepGone(rowsOf(list('abcde')), list('xyz')))).toBe('xyz')
  })
})
