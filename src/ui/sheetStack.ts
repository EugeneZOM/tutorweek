/** Open sheets and dialogs in the order they appeared, so that Escape closes only the top one. */
const layers: symbol[] = []
const leaving = new Set<symbol>()

/**
 * Keeps Tab inside a dialog. Returns what to focus instead of the browser's choice (null: nothing),
 * or undefined to let the browser move.
 */
export function tabTarget<T>(items: T[], active: unknown, back: boolean): T | null | undefined {
  if (items.length === 0) return null
  const edge = back ? items[0] : items.at(-1)
  // focus on the panel itself or outside the dialog counts as past the edge
  if (items.includes(active as T) && active !== edge) return undefined
  return back ? items.at(-1)! : items[0]
}

/** Is some sheet or dialog open already, one that is not on its way out? */
export const hasLayers = () => layers.some((id) => !leaving.has(id))

/** A layer started closing: a sheet that replaces it is not stacked on it. */
export const leaveLayer = (id: symbol) => void leaving.add(id)

export function openLayer(id = Symbol()) {
  layers.push(id)
  return {
    isTop: () => layers.at(-1) === id,
    remove: () => {
      const i = layers.indexOf(id)
      if (i >= 0) layers.splice(i, 1)
      leaving.delete(id)
    },
  }
}
