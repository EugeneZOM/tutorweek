import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { keyForSetup, lookUpKey, type KeyAccess } from '../data/keyAccess'
import { Vault } from '../data/vault'
import { deletionProblem } from '../data/accountDeletion'
import { DriveError } from '../data/driveKey'
import { t } from '../i18n'
import { Rich } from '../ui/Rich'
import { Button, Card, Field, Input, Warning } from '../ui/kit'
import { LockScene, PlaneScene, PlugScene } from '../ui/scenes'
import { confirmKept } from './confirmKept'
import { DeleteAccountSheet, type DeleteAccount } from './DeleteAccountSheet'
import { RecoveryCode } from './RecoveryCode'
import { Splash } from './Splash'
import { Waiting } from './Waiting'

type Phase =
  | { name: 'loading' }
  | { name: 'offline' }
  /** the account has no key yet */
  | { name: 'setup' }
  /** without Drive the code is the only spare key, so it must be saved right away */
  | { name: 'code'; vault: Vault }
  /** the data is sealed with a key this device doesn't have */
  | { name: 'unlock'; keyId: string }
  | { name: 'sealing'; vault: Vault; failed: boolean }

/** What this account needs; the key itself if it is at hand without another tap (just signed in). */
async function lookUp(access: KeyAccess): Promise<Phase | Vault> {
  try {
    const found = await lookUpKey(access)
    if (found instanceof Vault) return found
    return found ? { name: 'unlock', keyId: found } : { name: 'setup' }
  } catch (e) {
    console.error(e)
    return { name: 'offline' }
  }
}

/** Stands before the app until the device has the account's key. */
export function KeyGate({
  access,
  onOpen,
  onSignOut,
  deleteAccount,
}: {
  access: KeyAccess
  onOpen: (vault: Vault) => void
  /** `keyIsOld`: the key on this device opens nothing any more, so there is no point in saving it */
  onSignOut: (keyIsOld: boolean) => void
  deleteAccount: DeleteAccount
}) {
  const [deleting, setDeleting] = useState(false)
  const [phase, setPhase] = useState<Phase>({ name: 'loading' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [round, setRound] = useState(0)
  const lookAgain = useCallback(() => setRound((n) => n + 1), [])

  const seal = useCallback(
    async (vault: Vault) => {
      setPhase({ name: 'sealing', vault, failed: false })
      try {
        await access.sealOldRecords(vault)
        onOpen(vault)
      } catch (e) {
        console.error(e)
        // replaced on another device meanwhile: trying again with this key would never work
        const keyId = await access.currentKeyId().catch(() => vault.keyId)
        if (keyId !== vault.keyId) return lookAgain()
        setPhase({ name: 'sealing', vault, failed: true })
      }
    },
    [access, onOpen, lookAgain],
  )

  useEffect(() => {
    let current = true
    void lookUp(access).then((found) => {
      if (!current) return
      if (found instanceof Vault) void seal(found)
      else setPhase(found)
    })
    return () => {
      current = false
    }
  }, [access, seal, round])

  // started over on another device while this one asks for the key
  const asked = phase.name === 'unlock' ? phase.keyId : null
  useEffect(() => (asked ? access.watchKey(asked, lookAgain) : undefined), [access, asked, lookAgain])

  /** Runs a step; `failure` is the message for the user if it throws. */
  const attempt = async (failure: string, step: () => Promise<void>) => {
    setError(null)
    setBusy(true)
    try {
      await step()
    } catch (e) {
      const code = (e as { code?: string }).code
      if (code === 'auth/popup-closed-by-user') setError(t.key.windowClosed)
      else if (code !== 'auth/cancelled-popup-request') {
        console.error(e)
        setError(e instanceof DriveError && !e.noAccess ? (e.full ? t.key.driveFull : t.key.driveOff) : deletionProblem(e) === 'window' ? t.key.windowBlocked : failure)
      }
    } finally {
      setBusy(false)
    }
  }

  /** Makes this the account's key, unless another device has just been first. */
  const claim = async (vault: Vault, onDrive: boolean) => {
    const keyId = await access.claim(vault)
    if (keyId === vault.keyId) {
      if (onDrive) access.remindOfCode()
      return void seal(vault)
    }
    const other = onDrive ? await access.findOnDrive(keyId).catch(() => null) : null
    if (other) return void seal(other)
    setPhase({ name: 'unlock', keyId })
    setError(onDrive ? t.key.otherDevice : t.key.otherDeviceCode)
  }

  /** Tries once more if the account has got another key since this screen appeared. */
  const onNewKey = async <T,>(step: (keyId: string) => Promise<T>) => {
    const keyId = await access.currentKeyId()
    if (!keyId || keyId === asked) return undefined
    setPhase({ name: 'unlock', keyId })
    return step(keyId)
  }

  const problem = error && (
    <p role="alert" className="text-center text-sm text-pretty text-rose-700 dark:text-rose-400">
      {error}
    </p>
  )

  const page = (title: string, text: string, children: ReactNode, scene?: ReactNode) => (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col gap-5 px-5 pt-[max(2rem,20dvh)] pb-8">
      {scene && <div className="mx-auto w-44">{scene}</div>}
      <div className="space-y-2 text-center">
        <h1 className="text-balance text-2xl font-bold tracking-tight">{title}</h1>
        <p className="text-[15px] leading-relaxed text-pretty text-slate-600 dark:text-slate-300">
          <Rich text={text} />
        </p>
      </div>
      {children}
      {/* while setting up it stands by the button it is about */}
      {phase.name !== 'setup' && problem}
      <div className="flex flex-col gap-1">
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => onSignOut(phase.name === 'unlock')}>
          {t.settings.signOut}
        </Button>
        <button className="min-h-9 text-xs text-muted underline underline-offset-2" disabled={busy} onClick={() => setDeleting(true)}>
          {t.deletion.open}
        </button>
      </div>
      {deleting && <DeleteAccountSheet account={deleteAccount} onClose={() => setDeleting(false)} />}
    </div>
  )

  switch (phase.name) {
    case 'loading':
      return <Splash />

    case 'offline':
      return page(
        t.key.offlineTitle,
        t.key.offlineText,
        <Button
          variant="primary"
          size="lg"
          onClick={() => {
            setPhase({ name: 'loading' })
            lookAgain()
          }}
        >
          {t.key.retry}
        </Button>,
        <PlaneScene />,
      )

    case 'setup':
      return page(
        t.key.setupTitle,
        t.key.setupText,
        <>
          <Button
            variant="primary"
            size="lg"
            disabled={busy}
            onClick={() =>
              void attempt(t.key.driveFailed, async () => {
                const vault = await keyForSetup(access, true)
                await access.saveToDrive(vault)
                await claim(vault, true)
              })
            }
          >
            {busy ? t.key.wait : t.key.create}
          </Button>
          {problem}
          {error && (
            <Button
              disabled={busy}
              onClick={() =>
                void attempt(t.key.failed, async () => {
                  setPhase({ name: 'code', vault: await keyForSetup(access, false) })
                })
              }
            >
              {t.key.withoutDrive}
            </Button>
          )}
        </>,
      )

    case 'code':
      return page(
        t.key.codeTitle,
        t.key.codeOnlyText,
        <CodeSaved
          code={phase.vault.code}
          busy={busy}
          onDone={() => void attempt(t.key.failed, () => claim(phase.vault, false))}
        />,
      )

    case 'unlock':
      return page(
        t.key.unlockTitle,
        t.key.unlockText,
        <Unlock
          busy={busy}
          onDrive={() =>
            void attempt(t.key.driveFailed, async () => {
              const vault = (await access.findOnDrive(phase.keyId)) ?? (await onNewKey((keyId) => access.findOnDrive(keyId)))
              if (vault) void seal(vault)
              else setError(t.key.notOnDrive)
            })
          }
          onCode={(code) =>
            void attempt(t.key.failed, async () => {
              const vault = await Vault.open(code)
              if (!vault) return setError(t.key.badCode)
              if (vault.keyId !== phase.keyId && !(await onNewKey(async (keyId) => keyId === vault.keyId))) return setError(t.key.wrongCode)
              // the key was not found on Drive, or this code would not be needed: put it back for the next device
              if (access.hasDrive()) access.saveToDrive(vault).catch((e) => console.warn(e))
              void seal(vault)
            })
          }
          onStartOver={() =>
            void attempt(t.key.failed, async () => {
              await access.startOver(phase.keyId).catch(async (e) => {
                if (!(await onNewKey(async () => true))) throw e
              })
              lookAgain()
            })
          }
        />,
      )

    case 'sealing':
      // no way to sign out from here: finishing would leave the key on a signed-out device
      if (!phase.failed) return <Waiting title={t.key.sealingTitle} text={t.key.sealingText} scene={<LockScene />} />
      return page(
        t.failure.title,
        t.key.sealingFailed,
        <Button variant="primary" size="lg" onClick={() => void seal(phase.vault)}>
          {t.key.retry}
        </Button>,
        <PlugScene />,
      )
  }
}

function CodeSaved({ code, busy, onDone }: { code: string; busy: boolean; onDone: () => void }) {
  const [kept, setKept] = useState(false)
  return (
    <>
      <Card>
        <RecoveryCode code={code} onKept={() => setKept(true)} />
      </Card>
      <Warning>{t.key.codeWarning}</Warning>
      <Button variant="primary" size="lg" disabled={busy} onClick={async () => (await confirmKept(kept)) && onDone()}>
        {busy ? t.key.wait : t.key.codeSaved}
      </Button>
    </>
  )
}

function Unlock({ busy, onDrive, onCode, onStartOver }: { busy: boolean; onDrive: () => void; onCode: (code: string) => void; onStartOver: () => void }) {
  const [code, setCode] = useState('')
  // starting over takes two more taps
  const [lost, setLost] = useState(false)
  const [sure, setSure] = useState(false)
  return (
    <>
      <Button variant="primary" size="lg" disabled={busy} onClick={onDrive}>
        {busy ? t.key.wait : t.key.fromDrive}
      </Button>
      <Card>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            onCode(code)
          }}
        >
          <Field label={t.key.orCode}>
            <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXX-XXXX-…" autoComplete="off" autoCapitalize="characters" spellCheck={false} className="font-mono" />
          </Field>
          <Button type="submit" className="w-full" disabled={busy || !code.trim()}>
            {t.key.openWithCode}
          </Button>
        </form>
      </Card>
      {lost ? (
        <div className="space-y-3">
          <Warning>{t.key.lostText}</Warning>
          <Button variant="danger" className="w-full" disabled={busy} onClick={() => (sure ? onStartOver() : setSure(true))}>
            {sure ? t.key.startOverSure : t.key.startOver}
          </Button>
        </div>
      ) : (
        <Button variant="ghost" size="sm" onClick={() => setLost(true)}>
          {t.key.lost}
        </Button>
      )}
    </>
  )
}
