/**
 * What the user has just done and the screen should mark once, such as a lesson added. Told by the place that saves
 * it, so that nothing plays for a change that came from another device or each time a screen is opened.
 */
const expected = new Map<string, number>()
/** long enough for the change to be saved and the user to get to where it shows */
const VALID_MS = 60_000

export const expectMoment = (key: string) => void expected.set(key, Date.now() + VALID_MS)

/** Is it time to mark this? While rendering; `takeMoment` in an effect then makes sure it happens once. */
export const isMoment = (key: string) => Date.now() < (expected.get(key) ?? 0)

/** The same, but answers true only once. */
export function takeMoment(key: string) {
  const now = isMoment(key)
  expected.delete(key)
  return now
}
