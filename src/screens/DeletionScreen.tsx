import { useCallback, useEffect, useRef, useState } from 'react'
import { deletionProblem, type AccountDeletion, type DeletionProblem } from '../data/accountDeletion'
import { t } from '../i18n'
import { Button } from '../ui/kit'
import { Waiting } from './Waiting'

/** 'left': an earlier deletion was interrupted */
export type DeletionStart = 'confirmed' | 'left' | DeletionProblem

/** Takes the place of the app while everything is being deleted, so that nothing reads or writes the data meanwhile. */
export function DeletionScreen({
  deletion,
  start,
  onDone,
  onStop,
  onSignOut,
}: {
  deletion: AccountDeletion
  start: DeletionStart
  onDone: (keyLeft: boolean) => void
  onStop: () => void
  /** `started`: part of the data may be deleted already */
  onSignOut: (started: boolean) => void
}) {
  const [phase, setPhase] = useState<'running' | 'left' | DeletionProblem>(start === 'confirmed' ? 'running' : start)
  const [busy, setBusy] = useState(false)
  /** stopped at Google's window, before anything was deleted */
  const [untouched, setUntouched] = useState(start !== 'confirmed' && start !== 'left')
  /** false once the user chose to leave the key on Drive */
  const [withDrive, setWithDrive] = useState(true)

  const run = useCallback(
    async (drive: boolean) => {
      setPhase('running')
      setUntouched(false)
      try {
        await deletion.run(drive)
        onDone(!drive)
      } catch (e) {
        console.error(e)
        setPhase(deletionProblem(e))
      }
    },
    [deletion, onDone],
  )

  const started = useRef(false)
  useEffect(() => {
    if (start !== 'confirmed' || started.current) return
    started.current = true
    void run(true)
  }, [start, run])

  /** From a tap only: may open Google's window. */
  const resume = async (drive: boolean) => {
    setWithDrive(drive)
    setBusy(true)
    try {
      await deletion.confirm(drive)
    } catch (e) {
      const problem = deletionProblem(e)
      if (problem !== 'closed') setPhase(problem)
      return
    } finally {
      setBusy(false)
    }
    await run(drive)
  }

  if (phase === 'running') return <Waiting title={t.deletion.running} text={t.deletion.runningText} />
  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-5 px-5 py-8">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-bold tracking-tight text-balance">{untouched ? t.deletion.untouchedTitle : t.deletion.stoppedTitle}</h1>
        <p role="alert" className="text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
          {t.deletion.problems[phase === 'closed' ? 'signIn' : phase]}
        </p>
      </div>
      {phase === 'window' ? (
        <Button variant="primary" size="lg" onClick={() => onSignOut(!untouched)}>
          {t.settings.signOut}
        </Button>
      ) : phase === 'drive' || phase === 'driveOff' ? (
        <>
          <Button variant="primary" size="lg" disabled={busy} onClick={() => void resume(true)}>
            {busy ? t.key.wait : phase === 'drive' ? t.deletion.allowDrive : t.key.retry}
          </Button>
          <Button disabled={busy} onClick={() => void resume(false)}>
            {untouched ? t.deletion.allButKey : t.deletion.withoutDrive}
          </Button>
        </>
      ) : (
        <Button variant="primary" size="lg" disabled={busy} onClick={() => void resume(withDrive)}>
          {busy ? t.key.wait : t.deletion.resume}
        </Button>
      )}
      <Button
        variant="ghost"
        size="sm"
        disabled={busy}
        onClick={() => {
          deletion.cancel()
          onStop()
        }}
      >
        {untouched ? t.deletion.dontDelete : t.deletion.stop}
      </Button>
    </div>
  )
}
