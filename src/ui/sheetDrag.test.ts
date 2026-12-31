import { describe, expect, it } from 'vitest'
import { dragCloses, releaseSpeed } from './sheetDrag'

describe('closing a sheet by dragging', () => {
  it('closes after a long pull or a short flick', () => {
    expect(dragCloses(130, 0, 600)).toBe(true)
    expect(dragCloses(30, 0.8, 600)).toBe(true)
  })

  it('stays open after a short slow pull, a tap or a pull upwards', () => {
    expect(dragCloses(60, 0.1, 600)).toBe(false)
    expect(dragCloses(3, 2, 600)).toBe(false)
    expect(dragCloses(-200, -1, 600)).toBe(false)
  })

  it('stays open when the finger goes back up before release', () => {
    expect(dragCloses(200, -0.5, 600)).toBe(false)
  })

  it('needs a shorter pull on a low sheet', () => {
    expect(dragCloses(80, 0, 210)).toBe(true)
  })
})

describe('speed of a released drag', () => {
  /** a steady pull of `px` per 10 ms, 20 points */
  const pull = (px: number) => Array.from({ length: 20 }, (_, i) => ({ at: i * px, time: i * 10 }))

  it('is the speed of the last stretch', () => {
    expect(releaseSpeed(pull(10), 190)).toBeCloseTo(1)
    expect(releaseSpeed([{ at: 0, time: 0 }, { at: 40, time: 40 }], 40)).toBe(1)
  })

  it('a trembling finger does not decide the outcome', () => {
    const long = [...pull(10), { at: 189, time: 198 }]
    expect(dragCloses(189, releaseSpeed(long, 198), 600)).toBe(true)
    const short = [{ at: 0, time: 0 }, { at: 11, time: 400 }, { at: 12, time: 401 }]
    expect(dragCloses(12, releaseSpeed(short, 401), 600)).toBe(false)
  })

  it('a finger that rested before lifting is not a flick', () => {
    expect(releaseSpeed(pull(10), 400)).toBe(0)
  })

  it('is zero for a tap', () => {
    expect(releaseSpeed([{ at: 5, time: 0 }], 0)).toBe(0)
  })
})
