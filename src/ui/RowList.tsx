import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { FOLD_MS } from './fold'
import { calm } from './motion'
import { takeMoment } from './moments'

/** With more rows gone at once it is another list rather than a deletion. */
const FOLDED_AT_ONCE = 3
/** A change is mostly made in a sheet over the list: it needs this long to close. */
const SHEET_MS = 200
const SOFT = 'cubic-bezier(0.2, 0.8, 0.2, 1)'

/** The row flies up to its place and is lit for a moment. */
function light(row: HTMLElement, isNew: boolean) {
  const delay = SHEET_MS
  const cover = [{ boxShadow: '0 0 0 3px rgb(99 102 241 / 0.75)' }, { boxShadow: '0 0 0 3px rgb(99 102 241 / 0.75)', offset: 0.5 }, { boxShadow: '0 0 0 7px rgb(99 102 241 / 0)' }]
  row.style.borderRadius = '24px'
  if (isNew) row.animate([{ transform: 'translateY(90px) scale(0.94)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 460, delay, easing: SOFT, fill: 'backwards' })
  row.animate(cover, { duration: 1500, delay: delay + (isNew ? 300 : 100) })
  setTimeout(() => row.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), delay + 60)
}

/**
 * A list of records: a deleted row folds away, the others slide to their new places, and one the user has just
 * added or moved (moment `row:<id>`) is lit up. Another list (another day, a filter) needs another `key`.
 */
export function RowList<T extends { id: string }>({ items, className, children }: { items: T[]; className?: string; children: (item: T, index: number) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const seen = useRef<{ items: T[]; tops: Map<string, number> } | null>(null)
  const [gone, setGone] = useState<{ item: T; after?: string }[]>([])

  useLayoutEffect(() => {
    const rows = new Map([...box.current!.children].flatMap((el) => (el instanceof HTMLElement && el.dataset.row ? [[el.dataset.row, el] as const] : [])))
    const from = rows.values().next().value?.offsetTop ?? 0
    const tops = new Map([...rows].map(([id, el]) => [id, el.offsetTop - from]))
    const before = seen.current
    seen.current = { items, tops }
    if (calm()) return
    const removed = before?.items.filter((x) => !rows.has(x.id)) ?? []
    if (before && removed.length > 0) {
      if (removed.length <= FOLDED_AT_ONCE) {
        setGone(removed.map((item) => ({ item, after: before.items.slice(0, before.items.indexOf(item)).findLast((x) => rows.has(x.id))?.id })))
      }
    } else if (before && (before.items.length !== items.length || before.items.some((x, i) => x.id !== items[i].id))) {
      for (const [id, el] of rows) {
        const by = (before.tops.get(id) ?? tops.get(id)!) - tops.get(id)!
        if (by !== 0) el.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 320, easing: SOFT })
      }
    }
    for (const [id, el] of rows) if (takeMoment(`row:${id}`)) light(el, !!before && !before.tops.has(id))
  }, [items])

  useEffect(() => {
    if (gone.length === 0) return
    const timer = setTimeout(() => setGone([]), SHEET_MS + FOLD_MS)
    return () => clearTimeout(timer)
  }, [gone])

  const folding = (after?: string) =>
    gone
      .filter((g) => g.after === after && !items.some((x) => x.id === g.item.id))
      .map(({ item }) => (
        // drawn anew for its way out: its own entrance must not play again
        <div key={`gone-${item.id}`} inert aria-hidden="true" className="grid animate-fold-out" style={{ animationDelay: `${SHEET_MS}ms` }}>
          <div className="min-h-0 min-w-0 overflow-hidden **:animate-none!">{children(item, 0)}</div>
        </div>
      ))

  return (
    <div ref={box} className={className}>
      {folding()}
      {items.map((item, i) => [
        <div key={item.id} data-row={item.id} className="scroll-mt-24 scroll-mb-32">
          {children(item, i)}
        </div>,
        ...folding(item.id),
      ])}
    </div>
  )
}
