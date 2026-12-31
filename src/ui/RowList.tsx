import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { FOLD_MS } from './fold'
import { cx } from './format'
import { Card, Fold } from './kit'
import { SHEET_MS, calm } from './motion'
import { takeMoment } from './moments'
import { keepGone, rowsOf, type ShownRow } from './rows'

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

/** The row slides to its place from `by` pixels away. */
function slide(row: HTMLElement, by: number) {
  // the one going down pales on its way, or the texts would run into each other
  const midway = by < 0 ? [{ opacity: 0.15, offset: 0.25 }] : []
  row.animate([{ transform: `translateY(${by}px)`, opacity: 1 }, ...midway, { transform: 'none', opacity: 1 }], { duration: 300, easing: SOFT })
}

interface Props<T> {
  items: T[]
  className?: string
  children: (item: T, index: number) => ReactNode
  /** the rows are on one card */
  card?: boolean
  /** above the list while it has rows */
  head?: ReactNode
  /** instead of the list once its last row is gone */
  empty?: ReactNode
  /** rows after the first `limit` are folded away until `open` */
  rest?: { limit: number; open: boolean; className?: string }
  /** rows go right away: they are deleted in the list itself, not in a sheet over it */
  atOnce?: boolean
}

/**
 * A list of records: a deleted row folds away, the others slide to their new places, and one the user has just
 * added or moved (moment `row:<id>`) is lit up. Another list (another day, a filter) needs another `key`.
 */
export function RowList<T extends { id: string }>({ items, className, children, card, head, empty, rest, atOnce }: Props<T>) {
  const box = useRef<HTMLDivElement>(null)
  const seen = useRef<{ ids: string[]; tops: Map<string, number> } | null>(null)
  const [last, setLast] = useState(items)
  const [rows, setRows] = useState(() => rowsOf(items))
  if (items !== last) {
    setLast(items)
    setRows(calm() ? rowsOf(items) : keepGone(rows, items))
  }
  const restOpen = !!rest?.open
  const wait = atOnce ? 0 : SHEET_MS

  useLayoutEffect(() => {
    // only its own rows: a row may hold another list
    const lists = [box.current?.children[0], box.current?.children[1]?.firstElementChild]
    const all = lists.flatMap((x) => [...(x?.children ?? [])] as HTMLElement[])
    const els = new Map(all.flatMap((el) => (el.dataset.row ? [[el.dataset.row, el] as const] : [])))
    const from = (box.current?.firstElementChild as HTMLElement | null)?.offsetTop ?? 0
    const tops = new Map([...els].map(([id, el]) => [id, el.offsetTop - from]))
    const ids = rows.filter((x) => !x.out).map((x) => x.item.id)
    const before = seen.current
    seen.current = { ids, tops }
    if (calm()) return
    const changed = before && (before.ids.length !== ids.length || before.ids.some((id, i) => id !== ids[i]))
    const folding = rows.some((x) => x.out)
    if (changed && (folding || before.ids.every((id) => ids.includes(id)))) {
      for (const [id, el] of els) {
        const by = (before.tops.get(id) ?? tops.get(id)!) - tops.get(id)!
        if (by !== 0) slide(el, by)
        // the next one of a shortened list comes in while the deleted one goes
        else if (folding && !restOpen && !before.tops.has(id) && before.ids.includes(id)) {
          el.animate([{ height: 0, opacity: 0, overflow: 'hidden' }, { height: `${el.offsetHeight}px`, opacity: 1, overflow: 'hidden' }], { duration: FOLD_MS, delay: wait, easing: SOFT, fill: 'backwards' })
        }
      }
    }
    for (const [id, el] of els) if (takeMoment(`row:${id}`)) light(el, !!before && !before.tops.has(id))
  }, [rows, restOpen, wait])

  useEffect(() => {
    if (!rows.some((x) => x.out)) return
    const timer = setTimeout(() => setRows((list) => list.filter((x) => !x.out)), wait + FOLD_MS)
    return () => clearTimeout(timer)
  }, [rows, wait])

  /** the last rows are going: the whole list folds, and what stands for an empty one unfolds in its place */
  const ending = rows.length > 0 && items.length === 0
  const delay = { animationDelay: `${wait}ms` }
  const row = ({ item, index, out }: ShownRow<T>) => (
    <div
      key={item.id}
      data-row={out ? undefined : item.id}
      inert={out}
      aria-hidden={out || undefined}
      className={cx('scroll-mt-24 scroll-mb-32', out && !ending && 'grid animate-fold-out')}
      style={out && !ending ? delay : undefined}
    >
      <div className={cx(out && 'min-h-0 min-w-0 overflow-hidden')}>{children(item, index)}</div>
    </div>
  )
  const limit = rest?.limit ?? Infinity
  const list = (
    <div ref={box}>
      <div className={className}>{rows.filter((x) => x.index < limit).map(row)}</div>
      {rest && (
        <Fold open={rest.open && items.length > limit} className={rest.className}>
          {rows.filter((x) => x.index >= limit).map(row)}
        </Fold>
      )}
    </div>
  )
  return (
    <>
      {rows.length > 0 && (
        <div className={cx(ending && 'grid animate-fold-out')} style={ending ? delay : undefined}>
          <div className={cx('space-y-2.5', ending && 'min-h-0 min-w-0 overflow-hidden')}>
            {head}
            {card ? <Card className="p-0">{list}</Card> : list}
          </div>
        </div>
      )}
      {items.length === 0 && empty && (
        <div className={cx(ending && 'grid animate-fold-in')} style={ending ? delay : undefined}>
          <div className={cx(ending && 'min-h-0 min-w-0 overflow-hidden')}>{empty}</div>
        </div>
      )}
    </>
  )
}
