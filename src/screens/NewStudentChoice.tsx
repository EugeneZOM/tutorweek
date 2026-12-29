import { isTrialMode } from '../data/demo'
import { useData } from '../data/useData'
import { t } from '../i18n'
import { Button, Sheet } from '../ui/kit'
import { confirmRemoveDemo } from './confirmRemoveDemo'

/** Asked before the new-student form while demo data exists. */
export function NewStudentChoice({ onClose, onProceed }: { onClose: () => void; onProceed: () => void }) {
  const { data, rawStore } = useData()
  const trial = isTrialMode(data)
  return (
    <Sheet title={t.demo.choiceTitle} subtitle={t.demo.choiceSubtitle} onClose={onClose}>
      {(close) => (
        <div className="space-y-3">
          {trial && (
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              onClick={() => {
                onProceed()
                close()
              }}
            >
              {t.demo.trialStudent}
            </Button>
          )}
          <Button
            size="lg"
            className="w-full"
            onClick={async () => {
              // on "no" the choice stays open and nothing changes
              if (!(await confirmRemoveDemo(rawStore, data, t.demo.removeAndAdd))) return
              onProceed()
              close()
            }}
          >
            {t.demo.realStudent}
          </Button>
          <p className="px-1 text-xs text-slate-500">
            {trial ? t.demo.trialHint : t.demo.mixedHint}
          </p>
        </div>
      )}
    </Sheet>
  )
}
