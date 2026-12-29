import { useData } from '../data/useData'
import { t } from '../i18n'
import { Badge } from '../ui/kit'

/** Marks an invented student wherever the name is shown. */
export function TrialTag({ studentId }: { studentId?: string }) {
  const { data } = useData()
  return data.students.find((s) => s.id === studentId)?.demo ? <Badge tone="amber">{t.trialTag}</Badge> : null
}
