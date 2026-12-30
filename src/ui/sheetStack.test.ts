import { describe, expect, it } from 'vitest'
import { openLayer, tabTarget } from './sheetStack'

describe('sheet stack', () => {
  it('only the latest open sheet is on top', () => {
    const lower = openLayer()
    const upper = openLayer()
    expect([lower.isTop(), upper.isTop()]).toEqual([false, true])
    upper.remove()
    expect(lower.isTop()).toBe(true)
    lower.remove()
  })

  it('removing a lower sheet first leaves the upper one on top', () => {
    const lower = openLayer()
    const upper = openLayer()
    lower.remove()
    expect(upper.isTop()).toBe(true)
    upper.remove()
  })
})

describe('Tab inside a dialog', () => {
  const items = ['a', 'b', 'c']

  it('wraps at both ends', () => {
    expect(tabTarget(items, 'c', false)).toBe('a')
    expect(tabTarget(items, 'a', true)).toBe('c')
  })

  it('leaves the other moves to the browser', () => {
    expect(tabTarget(items, 'b', false)).toBeUndefined()
    expect(tabTarget(items, 'b', true)).toBeUndefined()
    expect(tabTarget(items, 'c', true)).toBeUndefined()
  })

  it('brings the focus in from the panel or the page', () => {
    expect(tabTarget(items, null, false)).toBe('a')
    expect(tabTarget(items, null, true)).toBe('c')
    expect(tabTarget([], null, false)).toBeNull()
  })
})
