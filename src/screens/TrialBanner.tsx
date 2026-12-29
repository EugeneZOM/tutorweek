import { demoCount, isTrialMode } from '../data/demo'
import { useData } from '../data/useData'
import { Button, Warning } from '../ui/kit'
import { confirmRemoveDemo } from './confirmRemoveDemo'

/** Shown on every screen while there is demo data. */
export function TrialBanner({ onRemoved }: { onRemoved: () => void }) {
  const { data, rawStore } = useData()
  if (demoCount(data) === 0) return null
  const trial = isTrialMode(data)
  return (
    <div className="mb-4">
      <Warning>
        <p>
          {trial ? (
            <>
              <b>Тестовий режим: дані вигадані.</b> Усе, що ви створите зараз, теж пробне й видалиться разом із ними.
            </>
          ) : (
            <b>Поруч зі справжніми учнями є тестові дані.</b>
          )}
        </p>
        <Button
          size="sm"
          className="mt-2 w-full"
          onClick={async () => {
            if (await confirmRemoveDemo(rawStore, data)) onRemoved()
          }}
        >
          {trial ? 'Видалити тестові й почати' : 'Видалити тестові дані'}
        </Button>
      </Warning>
    </div>
  )
}
