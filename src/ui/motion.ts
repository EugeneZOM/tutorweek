/** The styles in index.css stop their own animations; those started from code ask here. */
export const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** A change is mostly made in a sheet over the page: what shows it there waits for the sheet to close. */
export const SHEET_MS = 200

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
