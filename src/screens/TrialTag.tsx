import { useData } from '../data/useData'
import { t } from '../i18n'
import { cx } from '../ui/format'
import { Badge } from '../ui/kit'

/** Marks an invented student wherever the name is shown. */
export function TrialTag({ studentId }: { studentId?: string }) {
  const { data } = useData()
  return data.students.find((s) => s.id === studentId)?.demo ? <Badge tone="amber">{t.trialTag}</Badge> : null
}

/** A name with its mark: with no room for both, the mark goes under the name; a very long name takes two lines. */
export function NameLine({ name, studentId, className }: { name?: string; studentId?: string; className?: string }) {
  return (
    <span className={cx('flex min-w-0 flex-wrap items-center gap-x-1.5', className)}>
      <span className="line-clamp-2 min-w-0 wrap-anywhere">{name}</span>
      <TrialTag studentId={studentId} />
    </span>
  )
}
