import { useLayoutEffect, useRef, type RefObject } from 'react'

/** The styles in index.css stop their own animations; those started from code ask here. */
export const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Rows of the returned element slide to their new places when `ids`, one for each row, change their order. */
export function useReorder(ids: string[]): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null)
  const seen = useRef<{ ids: string[]; tops: Map<string, number> }>({ ids: [], tops: new Map() })
  useLayoutEffect(() => {
    const rows = [...(ref.current?.children ?? [])] as HTMLElement[]
    const { ids: old, tops } = seen.current
    seen.current = { ids, tops: new Map(ids.map((id, i) => [id, rows[i]?.offsetTop ?? 0])) }
    const moved = old.length === ids.length && ids.every((id) => tops.has(id)) && ids.some((id, i) => id !== old[i])
    if (!moved || calm()) return
    ids.forEach((id, i) => {
      const by = tops.get(id)! - (rows[i]?.offsetTop ?? 0)
      // the row going down pales on its way, or the texts would run into each other
      const midway = by < 0 ? [{ opacity: 0.15, offset: 0.25 }] : []
      if (by !== 0) rows[i]?.animate([{ transform: `translateY(${by}px)`, opacity: 1 }, ...midway, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' })
    })
  })
  return ref
}

/** Keeps an element where it is on the screen while the content above it folds. */
export function holdPlace(el: HTMLElement, ms: number) {
  let box = el.parentElement
  while (box && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement
  const scroller = box ?? document.scrollingElement
  const top = el.getBoundingClientRect().top
  const until = performance.now() + ms
  const step = () => {
    if (!scroller || !el.isConnected) return
    scroller.scrollTop += el.getBoundingClientRect().top - top
    if (performance.now() < until) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#f43f5e', '#0ea5e9']

/** A short burst of confetti over everything. */
export function celebrate() {
  if (calm()) return
  const layer = document.createElement('div')
  layer.setAttribute('aria-hidden', 'true')
  layer.style.cssText = 'position:fixed;inset:0;z-index:70;pointer-events:none;overflow:hidden'
  document.body.append(layer)
  const falls = Array.from({ length: 44 }, (_, i) => {
    const bit = document.createElement('div')
    bit.style.cssText = `position:absolute;left:50%;top:38%;width:8px;height:${i % 3 ? 12 : 8}px;border-radius:${i % 3 ? 2 : 8}px;opacity:0;background:${COLORS[i % COLORS.length]}`
    layer.append(bit)
    const x = (Math.random() - 0.5) * Math.min(window.innerWidth, 560)
    const up = 80 + Math.random() * 170
    const turn = (Math.random() - 0.5) * 900
    return bit.animate(
      [
        { transform: 'translate(0, 0) scale(0.4)', opacity: 1, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)' },
        { transform: `translate(${x * 0.8}px, ${-up}px) rotate(${turn / 2}deg)`, opacity: 1, offset: 0.35, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' },
        { transform: `translate(${x}px, ${260 + Math.random() * 160}px) rotate(${turn}deg)`, opacity: 0 },
      ],
      { duration: 1000 + Math.random() * 400, delay: Math.random() * 80 },
    ).finished
  })
  void Promise.allSettled(falls).then(() => layer.remove())
}
