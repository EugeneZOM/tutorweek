import { demoCount, isTrialMode } from '../data/demo'
import { useData } from '../data/useData'
import { t } from '../i18n'
import { Button, Warning } from '../ui/kit'
import { Rich } from '../ui/Rich'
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
          <Rich text={trial ? t.demo.bannerTrial : t.demo.bannerMixed} />
        </p>
        <Button
          size="sm"
          className="mt-2 w-full"
          onClick={async () => {
            if (await confirmRemoveDemo(rawStore, data)) onRemoved()
          }}
        >
          {trial ? t.demo.removeAndStart : t.demo.remove}
        </Button>
      </Warning>
    </div>
  )
}
