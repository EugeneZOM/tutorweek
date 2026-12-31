import { useEffect, useRef } from 'react'
import { useData } from '../data/useData'
import { editOver, latestOf, stillWaits, type SavedGoal } from '../domain/goalEdits'
import type { Goal } from '../domain/types'
import { t } from '../i18n'
import { toast } from '../ui/format'

const saved = new Map<string, SavedGoal>()

/**
 * Changes a goal as it is now. In the cloud a change shows in the data only after it is encrypted: topics ticked
 * one right after another would otherwise each start from the goal without the tick before.
 */
export function useGoalEdit() {
  const { data, store } = useData()
  // an edit may come after a question to the user: by then the goal may have changed on another device
  const live = useRef(data)
  useEffect(() => {
    live.current = data
  }, [data])
  const shown = (id: string) => live.current.goals.find((g) => g.id === id)
  const recent = (goal: Goal) => {
    const last = saved.get(goal.id)
    return last && stillWaits(goal, last, Date.now()) ? last : undefined
  }
  /** the goal with the changes that do not show yet */
  const latest = (goal: Goal): Goal => {
    const now = shown(goal.id) ?? goal
    return latestOf(now, recent(now)).doc
  }
  /** False, and the user is told, if the goal has been deleted meanwhile. */
  const edit = (id: string, change: (goal: Goal) => Goal): boolean => {
    const goal = shown(id)
    if (!goal) {
      toast(t.goals.gone, 'error')
      return false
    }
    const next = editOver(goal, recent(goal), change, Date.now())
    saved.set(id, next)
    void store.put('goals', next.doc)
    return true
  }
  return { edit, latest }
}
