import { merge, stamp, type Version } from './merge'
import type { Goal } from './types'

/** A goal just saved here, which the data may not show yet. */
export interface SavedGoal {
  doc: Goal
  times: Version['times']
  /** what the data showed when it was saved */
  base: Goal
  at: number
}

/** how long a change may take to show once the data has changed in some way */
const SHOWN_WITHIN = 1500

/** Whether a saved change may still be missing from the goal the data shows: surely so while that goal is the very same. */
export const stillWaits = (shown: Goal, saved: SavedGoal, now: number): boolean => shown === saved.base || now - saved.at < SHOWN_WITHIN

/** as the data shows it: any edit made here is later */
const asShown = (goal: Goal): Version => ({ doc: goal, times: { '*': 0 } })

/** The goal as shown, with what was just changed here on top: a change from another device in between stays. */
export function latestOf(shown: Goal, saved: SavedGoal | undefined): { doc: Goal; times: Version['times'] } {
  if (!saved) return { doc: shown, times: { '*': 0 } }
  const { doc, times } = merge('goals', asShown(saved.base), saved, asShown(shown))
  return { doc: doc as Goal, times }
}

export function editOver(shown: Goal, saved: SavedGoal | undefined, change: (goal: Goal) => Goal, now: number): SavedGoal {
  const before = latestOf(shown, saved)
  const doc = change(before.doc)
  return { doc, times: stamp('goals', before, doc, now), base: shown, at: now }
}
