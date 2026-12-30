import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { KeyAccess } from '../data/keyAccess'
import { Vault, newCode } from '../data/vault'
import { t } from '../i18n'
import { Rich } from '../ui/Rich'
import { Button, Card, Field, Input, Warning } from '../ui/kit'
import { RecoveryCode } from './RecoveryCode'
import { Splash } from './Splash'

type Phase =
  | { name: 'loading' }
  | { name: 'offline' }
  /** the account has no key yet */
  | { name: 'setup' }
  | { name: 'code'; vault: Vault; onDrive: boolean }
  /** the data is sealed with a key this device doesn't have */
  | { name: 'unlock'; keyId: string }
  | { name: 'sealing'; vault: Vault; failed: boolean }

/** What this account needs; the key itself if it is at hand without another tap (just signed in). */
async function lookUp(access: KeyAccess): Promise<Phase | Vault> {
  try {
    const keyId = await access.currentKeyId()
    if (!keyId) return { name: 'setup' }
    const vault = access.hasDrive() ? await access.findOnDrive(keyId).catch(() => null) : null
    return vault ?? { name: 'unlock', keyId }
  } catch (e) {
    console.error(e)
    return { name: 'offline' }
  }
}

/** Stands before the app until the device has the account's key. */
export function KeyGate({ access, onOpen, onSignOut }: { access: KeyAccess; onOpen: (vault: Vault) => void; onSignOut: () => void }) {
  const [phase, setPhase] = useState<Phase>({ name: 'loading' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const seal = useCallback(
    async (vault: Vault) => {
      setPhase({ name: 'sealing', vault, failed: false })
      try {
        await access.sealOldRecords(vault)
        onOpen(vault)
      } catch (e) {
        console.error(e)
        setPhase({ name: 'sealing', vault, failed: true })
      }
    },
    [access, onOpen],
  )

  const [round, setRound] = useState(0)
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

  /** Runs a step; `failure` is the message for the user if it throws. */
  const attempt = async (failure: string, step: () => Promise<void>) => {
    setError(null)
    setBusy(true)
    try {
      await step()
    } catch (e) {
      const code = (e as { code?: string }).code
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        console.error(e)
        setError(failure)
      }
    } finally {
      setBusy(false)
    }
  }

  const page = (title: string, text: string, children: ReactNode) => (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-5 px-5 py-8">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        <p className="text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
          <Rich text={text} />
        </p>
      </div>
      {children}
      {error && (
        <p role="alert" className="text-center text-sm text-rose-700 dark:text-rose-400">
          {error}
        </p>
      )}
      {/* not halfway through sealing: finishing it would leave the key on a signed-out device */}
      {!(phase.name === 'sealing' && !phase.failed) && (
        <Button variant="ghost" size="sm" disabled={busy} onClick={onSignOut}>
          {t.settings.signOut}
        </Button>
      )}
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
            setRound(round + 1)
          }}
        >
          {t.key.retry}
        </Button>,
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
                // a key from an earlier attempt that was not finished
                const vault = (await access.findOnDrive()) ?? (await Vault.open(await newCode()))!
                await access.saveToDrive(vault)
                setPhase({ name: 'code', vault, onDrive: true })
              })
            }
          >
            {busy ? t.key.wait : t.key.create}
          </Button>
          {error && (
            <Button
              disabled={busy}
              onClick={() =>
                void attempt(t.key.failed, async () => {
                  setPhase({ name: 'code', vault: (await Vault.open(await newCode()))!, onDrive: false })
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
        phase.onDrive ? t.key.codeText : t.key.codeOnlyText,
        <CodeSaved
          code={phase.vault.code}
          busy={busy}
          onDone={() =>
            void attempt(t.key.failed, async () => {
              const { vault } = phase
              const keyId = await access.claim(vault)
              if (keyId === vault.keyId) return void seal(vault)
              setPhase({ name: 'unlock', keyId })
              setError(t.key.otherDevice)
            })
          }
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
              const vault = await access.findOnDrive(phase.keyId)
              if (vault) void seal(vault)
              else setError(t.key.notOnDrive)
            })
          }
          onCode={(code) =>
            void attempt(t.key.failed, async () => {
              const vault = await Vault.open(code)
              if (!vault) setError(t.key.badCode)
              else if (vault.keyId !== phase.keyId) setError(t.key.wrongCode)
              else void seal(vault)
            })
          }
          onStartOver={() =>
            void attempt(t.key.failed, async () => {
              await access.startOver()
              setPhase({ name: 'setup' })
            })
          }
        />,
      )

    case 'sealing':
      return page(
        phase.failed ? t.failure.title : t.key.sealingTitle,
        phase.failed ? t.key.sealingFailed : t.key.sealingText,
        phase.failed && (
          <Button variant="primary" size="lg" onClick={() => void seal(phase.vault)}>
            {t.key.retry}
          </Button>
        ),
      )
  }
}

function CodeSaved({ code, busy, onDone }: { code: string; busy: boolean; onDone: () => void }) {
  const [saved, setSaved] = useState(false)
  return (
    <>
      <Card>
        <RecoveryCode code={code} />
      </Card>
      <Warning>{t.key.codeWarning}</Warning>
      <label className="flex min-h-11 items-center gap-3 text-[15px] font-medium">
        <input type="checkbox" className="h-5 w-5 shrink-0 accent-indigo-600" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
        {t.key.codeSaved}
      </label>
      <Button variant="primary" size="lg" disabled={!saved || busy} onClick={onDone}>
        {busy ? t.key.wait : t.key.continue}
      </Button>
    </>
  )
}

function Unlock({ busy, onDrive, onCode, onStartOver }: { busy: boolean; onDrive: () => void; onCode: (code: string) => void; onStartOver: () => void }) {
  const [code, setCode] = useState('')
  // starting over takes two more taps; the app's confirm dialog is not on screen here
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
