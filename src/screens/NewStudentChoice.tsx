import { isTrialMode } from '../data/demo'
import { useData } from '../data/useData'
import { Button, Sheet } from '../ui/kit'
import { confirmRemoveDemo } from './confirmRemoveDemo'

/** Asked before the new-student form while demo data exists. */
export function NewStudentChoice({ onClose, onProceed }: { onClose: () => void; onProceed: () => void }) {
  const { data, rawStore } = useData()
  const trial = isTrialMode(data)
  return (
    <Sheet title="Якого учня додати?" subtitle="Зараз у застосунку є тестові дані" onClose={onClose}>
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
              Пробного — щоб подивитися, як усе працює
            </Button>
          )}
          <Button
            size="lg"
            className="w-full"
            onClick={async () => {
              // on "no" the choice stays open and nothing changes
              if (!(await confirmRemoveDemo(rawStore, data, 'Видалити й додати'))) return
              onProceed()
              close()
            }}
          >
            Справжнього — видалити тестові дані
          </Button>
          <p className="px-1 text-xs text-slate-500">
            {trial
              ? 'Пробний учень отримає позначку «тест» і зникне разом з тестовими даними.'
              : 'Щоб не плутати вигадане зі справжнім, нового учня можна додати лише без тестових даних.'}
          </p>
        </div>
      )}
    </Sheet>
  )
}
