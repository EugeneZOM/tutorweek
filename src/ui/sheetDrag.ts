import { useRef, useState, type PointerEvent, type RefObject } from 'react'

/** Is a released drag long or fast enough to close the sheet? `dy` in px, `speed` in px/ms, both positive downwards. */
export function dragCloses(dy: number, speed: number, height: number) {
  if (dy < 10) return false
  // a flick closes even when short; moving back up keeps the sheet open
  return speed > 0.5 || (speed > -0.1 && dy > Math.min(120, height / 3))
}

/**
 * Pulling a sheet down by its top closes it. Spread `handlers` on the grab area, which needs `touch-action: none`.
 * `dragged` turns true for good: the entrance animation must go then, as it overrides the transform set here.
 */
export function useSheetDrag(panelRef: RefObject<HTMLElement | null>, close: () => void) {
  const [dragged, setDragged] = useState(false)
  const drag = useRef<{ id: number; startY: number; y: number; time: number; speed: number } | null>(null)

  const release = (e: PointerEvent, cancelled: boolean) => {
    const d = drag.current
    const panel = panelRef.current
    if (!d || !panel || d.id !== e.pointerId) return
    drag.current = null
    // the finger rested before lifting: not a flick
    const speed = e.timeStamp - d.time > 80 ? 0 : d.speed
    // the exit animation goes on from the current transform
    if (!cancelled && dragCloses(d.y - d.startY, speed, panel.offsetHeight)) return close()
    panel.style.transition = 'transform 0.25s var(--ease-out-soft)'
    panel.style.transform = ''
  }

  const handlers = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      const target = e.target as Element
      if (drag.current || e.button !== 0 || target.closest('button, a')) return
      // with a mouse only the bar drags, so that the title can still be selected
      if (e.pointerType === 'mouse' && !target.closest('[data-grab]')) return
      e.currentTarget.setPointerCapture(e.pointerId)
      drag.current = { id: e.pointerId, startY: e.clientY, y: e.clientY, time: e.timeStamp, speed: 0 }
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const d = drag.current
      const panel = panelRef.current
      if (!d || !panel || d.id !== e.pointerId) return
      const dt = e.timeStamp - d.time
      if (dt > 0) d.speed = (e.clientY - d.y) / dt
      d.y = e.clientY
      d.time = e.timeStamp
      setDragged(true)
      panel.style.transition = 'none'
      panel.style.transform = `translateY(${Math.max(0, d.y - d.startY)}px)`
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => release(e, false),
    onPointerCancel: (e: PointerEvent<HTMLElement>) => release(e, true),
  }
  return { dragged, handlers }
}
