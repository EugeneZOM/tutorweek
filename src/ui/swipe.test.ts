import { describe, expect, it } from 'vitest'
import { goesSideways, swipeStep } from './swipe'

describe('swiping to another day', () => {
  it('goes later with the finger to the left, earlier to the right', () => {
    expect(swipeStep(-130, 0, 360)).toBe(1)
    expect(swipeStep(130, 0, 360)).toBe(-1)
  })

  it('takes a short flick', () => {
    expect(swipeStep(-40, -0.8, 360)).toBe(1)
    expect(swipeStep(40, 0.8, 360)).toBe(-1)
  })

  it('stays after a short slow move, a tap, or when the finger comes back', () => {
    expect(swipeStep(-60, -0.1, 360)).toBe(0)
    expect(swipeStep(-8, -2, 360)).toBe(0)
    expect(swipeStep(-200, 0.6, 360)).toBe(0)
  })

  it('leaves scrolling alone', () => {
    expect(goesSideways(14, 12)).toBe(false)
    expect(goesSideways(6, 0)).toBe(false)
    expect(goesSideways(-20, 8)).toBe(true)
  })
})
