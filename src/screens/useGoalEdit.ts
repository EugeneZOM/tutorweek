import { useData } from '../data/useData'
import type { Goal } from '../domain/types'

/** how long a saved change may take to show in the data */
const SHOWN_WITHIN = 1500
const saved = new Map<string, { goal: Goal; at: number }>()

/**
 * Changes a goal as it is now. In the cloud a change shows in the data only after it is encrypted: topics ticked
 * one right after another would otherwise each start from the goal without the tick before.
 */
export function useGoalEdit() {
  const { data, store } = useData()
  return (id: string, change: (goal: Goal) => Goal) => {
    const last = saved.get(id)
    const goal = last && Date.now() - last.at < SHOWN_WITHIN ? last.goal : data.goals.find((g) => g.id === id)
    if (!goal) return
    const next = change(goal)
    saved.set(id, { goal: next, at: Date.now() })
    void store.put('goals', next)
  }
}
