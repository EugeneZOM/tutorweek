/** Open sheets and dialogs in the order they appeared, so that Escape closes only the top one. */
const layers: symbol[] = []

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

/** Is some sheet or dialog open already? */
export const hasLayers = () => layers.length > 0

export function openLayer() {
  const id = Symbol()
  layers.push(id)
  return {
    isTop: () => layers.at(-1) === id,
    remove: () => {
      const i = layers.indexOf(id)
      if (i >= 0) layers.splice(i, 1)
    },
  }
}
