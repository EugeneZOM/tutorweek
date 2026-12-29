/** Open sheets and dialogs in the order they appeared, so that Escape closes only the top one. */
const layers: symbol[] = []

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
