import { useRef, useState, type PointerEvent, type RefObject } from 'react'

/** Is a released drag long or fast enough to close the sheet? `dy` in px, `speed` in px/ms, both positive downwards. */
export function dragCloses(dy: number, speed: number, height: number) {
  if (dy < 10) return false
  // a flick closes even when short; moving back up keeps the sheet open
  return speed > 0.5 || (speed > -0.1 && dy > Math.min(120, height / 3))
}

/** `at` is the place along the way of the drag, px */
type Point = { at: number; time: number }

/** The end of a drag that counts for its speed, ms: long enough for a trembling finger not to matter. */
const SPEED_WINDOW = 100

/** Speed at the moment of release in px/ms. `path` runs from the oldest point; a finger at rest adds no points. */
export function releaseSpeed(path: Point[], now: number) {
  const since = now - SPEED_WINDOW
  const start = path.findLast((p) => p.time <= since) ?? path[0]
  const dt = now - Math.max(start.time, since)
  return dt > 0 ? (path.at(-1)!.at - start.at) / dt : 0
}

/**
 * Pulling a sheet down by its top closes it, unless `close` answers false. Spread `handlers` on the grab area, which needs `touch-action: none`.
 * `dragged` turns true for good: the entrance animation must go then, as it overrides the transform set here.
 */
export function useSheetDrag(panelRef: RefObject<HTMLElement | null>, close: () => Promise<boolean>) {
  const [dragged, setDragged] = useState(false)
  const drag = useRef<{ id: number; path: Point[] } | null>(null)

  const back = (panel: HTMLElement) => {
    panel.style.transition = 'transform 0.25s var(--ease-out-soft)'
    panel.style.transform = ''
  }

  const release = (e: PointerEvent, cancelled: boolean) => {
    const d = drag.current
    const panel = panelRef.current
    if (!d || !panel || d.id !== e.pointerId) return
    drag.current = null
    const dy = d.path.at(-1)!.at - d.path[0].at
    // the exit animation goes on from the current transform
    if (!cancelled && dragCloses(dy, releaseSpeed(d.path, e.timeStamp), panel.offsetHeight)) {
      // asked about unsaved input and stayed: the sheet goes back up
      void close().then((closed) => closed || back(panel))
      return
    }
    back(panel)
  }

  const handlers = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      const target = e.target as Element
      if (drag.current || e.button !== 0 || target.closest('button, a')) return
      // with a mouse only the bar drags, so that the title can still be selected
      if (e.pointerType === 'mouse' && !target.closest('[data-grab]')) return
      e.currentTarget.setPointerCapture(e.pointerId)
      drag.current = { id: e.pointerId, path: [{ at: e.clientY, time: e.timeStamp }] }
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const d = drag.current
      const panel = panelRef.current
      if (!d || !panel || d.id !== e.pointerId) return
      d.path.push({ at: e.clientY, time: e.timeStamp })
      setDragged(true)
      panel.style.transition = 'none'
      panel.style.transform = `translateY(${Math.max(0, e.clientY - d.path[0].at)}px)`
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => release(e, false),
    onPointerCancel: (e: PointerEvent<HTMLElement>) => release(e, true),
  }
  return { dragged, handlers }
}
