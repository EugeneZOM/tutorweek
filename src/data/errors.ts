/** Failures of the store that the user must hear about: saving and loading happen in the background. */
export type DataError = 'load' | 'save' | 'calendar' | 'decrypt'

const listeners = new Set<(e: DataError) => void>()

export function reportDataError(kind: DataError, cause: unknown) {
  console.error(cause)
  for (const l of listeners) l(kind)
}

export function onDataError(l: (e: DataError) => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
