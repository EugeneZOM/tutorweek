import { describe, expect, it } from 'vitest'
import { openLayer } from './sheetStack'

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
