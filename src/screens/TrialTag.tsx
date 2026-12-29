import { useData } from '../data/useData'
import { Badge } from '../ui/kit'

/** Marks an invented student wherever the name is shown. */
export function TrialTag({ studentId }: { studentId?: string }) {
  const { data } = useData()
  return data.students.find((s) => s.id === studentId)?.demo ? <Badge tone="amber">тест</Badge> : null
}
