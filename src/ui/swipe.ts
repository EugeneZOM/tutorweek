import { useEffect, useRef, type MouseEvent, type PointerEvent, type RefObject } from 'react'
import { calm } from './motion'
import { releaseSpeed } from './sheetDrag'

/** The finger has moved far enough to tell that it goes sideways and doesn't scroll the page. */
export const goesSideways = (dx: number, dy: number) => Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.5

/** Where a released swipe leads: 1 to what comes later (finger to the left), -1 to what was earlier, 0 nowhere. `speed` in px/ms. */
export function swipeStep(dx: number, speed: number, width: number): -1 | 0 | 1 {
  const far = Math.abs(dx)
  const along = speed * Math.sign(dx)
  if (far < 24) return 0
  // a flick counts even when short; moving back before lifting calls it off
  if (along > 0.4 || (along > -0.1 && far > Math.min(110, width / 4))) return dx < 0 ? 1 : -1
  return 0
}

/** The edges of the screen belong to the system's "back" gesture. */
const EDGE = 24
/** The content is pulled along with some resistance: there is nothing drawn beside it. */
const PULL = 0.55
const LEAVE_MS = 110
/** A click this soon after a swipe is its tail, not a tap. */
const TAIL_MS = 350

type Swipe = { id: number; x: number; y: number; path: { at: number; time: number }[]; going: boolean }

/**
 * A sideways swipe of a finger calls `onStep`. Spread `handlers` on the area, which needs `touch-action: pan-y`,
 * and put `moving` on the part that follows the finger: it must have no animation of its own that sets `transform`.
 */
export function useSwipe(onStep: (step: -1 | 1) => void): { moving: RefObject<HTMLDivElement | null>; handlers: object } {
  const moving = useRef<HTMLDivElement>(null)
  const swipe = useRef<Swipe | null>(null)
  const swipedAt = useRef(-Infinity)
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(
    () => () => {
      clearTimeout(leaving.current)
      leaving.current = undefined
    },
    [],
  )

  const place = (x: number, opacity: number, transition: string) => {
    const el = moving.current
    if (!el) return
    el.style.transition = transition
    el.style.transform = x ? `translateX(${x}px)` : ''
    el.style.opacity = opacity === 1 ? '' : String(opacity)
  }

  const release = (e: PointerEvent<HTMLElement>, cancelled: boolean) => {
    const s = swipe.current
    if (!s || s.id !== e.pointerId) return
    swipe.current = null
    if (!s.going) return
    swipedAt.current = e.timeStamp
    const dx = s.path.at(-1)!.at - s.x
    const step = cancelled ? 0 : swipeStep(dx, releaseSpeed(s.path, e.timeStamp), e.currentTarget.offsetWidth)
    if (step === 0) return place(0, 1, 'transform 0.25s var(--ease-out-soft)')
    if (calm()) return onStep(step)
    place(dx * PULL - step * 40, 0, `transform ${LEAVE_MS}ms ease-in, opacity ${LEAVE_MS}ms ease-in`)
    leaving.current = setTimeout(() => {
      leaving.current = undefined
      place(0, 1, 'none')
      onStep(step)
    }, LEAVE_MS)
  }

  const handlers = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.pointerType === 'mouse' || leaving.current !== undefined) return
      // a second finger: not a swipe
      if (swipe.current) {
        if (swipe.current.going) place(0, 1, 'transform 0.25s var(--ease-out-soft)')
        swipe.current = null
        return
      }
      if (!e.isPrimary || e.clientX < EDGE || e.clientX > window.innerWidth - EDGE) return
      swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY, path: [{ at: e.clientX, time: e.timeStamp }], going: false }
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const s = swipe.current
      if (!s || s.id !== e.pointerId) return
      const dx = e.clientX - s.x
      const dy = e.clientY - s.y
      s.path.push({ at: e.clientX, time: e.timeStamp })
      if (!s.going) {
        if (!goesSideways(dx, dy)) {
          if (Math.abs(dy) > 10) swipe.current = null
          return
        }
        s.going = true
        // what is under the finger may be drawn anew meanwhile
        e.currentTarget.setPointerCapture(e.pointerId)
      }
      if (!calm()) place(dx * PULL, 1, 'none')
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => release(e, false),
    onPointerCancel: (e: PointerEvent<HTMLElement>) => release(e, true),
    // the lesson under the finger must not open
    onClickCapture: (e: MouseEvent<HTMLElement>) => {
      if (e.timeStamp - swipedAt.current > TAIL_MS) return
      e.preventDefault()
      e.stopPropagation()
    },
  }
  return { moving, handlers }
}
