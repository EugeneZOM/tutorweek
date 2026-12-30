import { describe, expect, it } from 'vitest'
import { dragCloses } from './sheetDrag'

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
