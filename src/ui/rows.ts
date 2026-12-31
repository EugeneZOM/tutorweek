/** A row of a list on the screen; `out`: its record is gone and it is on its way out. */
export interface ShownRow<T> {
  item: T
  index: number
  out: boolean
}

/** With more rows gone at once it is another list rather than a deletion. */
const FOLDED_AT_ONCE = 3

export const rowsOf = <T,>(items: T[]): ShownRow<T>[] => items.map((item, index) => ({ item, index, out: false }))

/** The new list with the rows that have just gone still in their places. */
export function keepGone<T extends { id: string }>(shown: ShownRow<T>[], items: T[]): ShownRow<T>[] {
  const here = new Set(items.map((x) => x.id))
  const next = rowsOf(items)
  if (shown.filter((x) => !x.out && !here.has(x.item.id)).length > FOLDED_AT_ONCE) return next
  shown.forEach((row, i) => {
    if (here.has(row.item.id)) return
    // the row above is in the new list already: it either stays or has been put there just now
    const above = i > 0 ? next.findIndex((x) => x.item.id === shown[i - 1].item.id) : -1
    next.splice(above + 1, 0, { ...row, out: true })
  })
  return next
}
