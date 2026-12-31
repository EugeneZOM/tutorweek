import { useData } from '../data/useData'
import { editOver, latestOf, type SavedGoal } from '../domain/goalEdits'
import type { Goal } from '../domain/types'

/** how long a saved change may take to show in the data */
const SHOWN_WITHIN = 1500
const saved = new Map<string, SavedGoal>()

/**
 * Changes a goal as it is now. In the cloud a change shows in the data only after it is encrypted: topics ticked
 * one right after another would otherwise each start from the goal without the tick before.
 */
export function useGoalEdit() {
  const { data, store } = useData()
  const shown = (id: string) => data.goals.find((g) => g.id === id)
  const recent = (id: string) => {
    const last = saved.get(id)
    return last && Date.now() - last.at < SHOWN_WITHIN ? last : undefined
  }
  /** the goal with the changes that do not show yet */
  const latest = (goal: Goal): Goal => latestOf(shown(goal.id) ?? goal, recent(goal.id)).doc
  const edit = (id: string, change: (goal: Goal) => Goal) => {
    const goal = shown(id)
    if (!goal) return
    const next = editOver(goal, recent(id), change, Date.now())
    saved.set(id, next)
    void store.put('goals', next.doc)
  }
  return { edit, latest }
}
