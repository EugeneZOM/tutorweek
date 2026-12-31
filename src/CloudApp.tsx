import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { User } from 'firebase/auth'
import { DataProvider } from './data/DataContext'
import { setBackupOwner } from './data/backup'
import { deviceKey, isSealingUnfinished, saveDeviceKey } from './data/deviceKey'
import { EncryptedStore } from './data/encryptedStore'
import { accountDeletion, calendarAccess, dropLeftOfflineCopy, dropSignedOutCopy, forgetUnsent, hasUnsentChanges, keyAccess, sealOldRecords, sealedRecords, signIn, signOutUser, watchKeyChange, watchUser } from './data/firebase'
import { openOutbox } from './data/outbox'
import { isSpareKeyReminderDue, postponeSpareKeyReminder, stopSpareKeyReminder } from './data/spareKey'
import type { Vault } from './data/vault'
import { today } from './domain/dates'
import { t } from './i18n'
import type { DeleteAccount } from './screens/DeleteAccountSheet'
import { DeletionScreen, type DeletionStart } from './screens/DeletionScreen'
import { KeyGate } from './screens/KeyGate'
import type { Account } from './screens/SettingsView'
import { SignOutSheet } from './screens/SignOutSheet'
import { Splash } from './screens/Splash'
import { isStandalone } from './ui/install'
import { Button } from './ui/kit'
import { confirmAction } from './ui/format'
import { LanguagePicker } from './ui/LanguagePicker'

export default function CloudApp({ renderApp }: { renderApp: (account: Account) => ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  /** what to say after an account was deleted */
  const [deleted, setDeleted] = useState<string | null>(null)
  useEffect(() => {
    let latest = 0
    // one after another: clearing the offline copy must not run under a session, neither the old one nor a new one
    let clearing = Promise.resolve()
    const stop = watchUser((u) => {
      const turn = ++latest
      if (!u) {
        setUser(undefined)
        clearing = clearing.then(dropSignedOutCopy)
      }
      void clearing.then(() => {
        if (turn !== latest) return
        if (u) setBackupOwner(u.uid)
        setUser(u)
        if (u) setDeleted(null)
      })
    })
    return () => {
      latest = Infinity
      stop()
    }
  }, [])
  if (user === undefined) return <Splash />
  if (!user) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-8 px-6 text-center">
        <div className="animate-fade-up">
          <img src="/icon-192.png" alt="" className="mx-auto h-20 w-20 rounded-[22px] shadow-xl shadow-indigo-500/30" />
          <h1 className="mt-5 text-3xl font-bold tracking-tight">TutorWeek</h1>
          <p className="mt-2 text-muted">{t.login.tagline}</p>
        </div>
        {deleted && (
          <p role="status" className="max-w-xs rounded-2xl bg-emerald-50 p-3.5 text-sm text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
            {deleted}
          </p>
        )}
        <Button variant="primary" size="lg" className="w-full max-w-xs animate-fade-up [animation-delay:120ms]" onClick={() => signIn().catch((e) => setError(String(e?.message ?? e)))}>
          {t.login.google}
        </Button>
        <p className="max-w-xs text-xs text-muted">{t.login.why}</p>
        {!isStandalone() && (
          <a href="/install" className="py-2 text-sm font-semibold text-indigo-600 dark:text-indigo-400">
            {t.login.howToInstall}
          </a>
        )}
        {error && <p className="text-sm text-rose-700 dark:text-rose-400">{t.login.failed}</p>}
        <div className="w-full max-w-60">
          <LanguagePicker size="sm" />
        </div>
        <a href="/privacy" className="text-xs text-muted underline underline-offset-2">
          {t.privacy.link}
        </a>
      </div>
    )
  }
  return <AccountGate key={user.uid} user={user} renderApp={renderApp} onDeleted={setDeleted} />
}

async function leave(stayed: () => boolean = () => false) {
  const unsent = await hasUnsentChanges()
  if (stayed()) return
  if (unsent) {
    const ok = await confirmAction({ title: t.settings.unsentTitle, message: t.settings.unsentText, confirmLabel: t.settings.signOutAnyway, cancelLabel: t.settings.staySignedIn })
    if (!ok) return
  }
  await signOutUser()
}

/** Shows the app, or the deletion of the account in its place. */
function AccountGate({ user, renderApp, onDeleted }: { user: User; renderApp: (account: Account) => ReactNode; onDeleted: (message: string) => void }) {
  const deletion = useMemo(() => accountDeletion(user.uid), [user.uid])
  const [deleting, setDeleting] = useState<DeletionStart | null>(() => (deletion.isStarted() ? 'left' : null))
  const deleteAccount = useMemo<DeleteAccount>(() => ({ deletion, start: (problem) => setDeleting(problem ?? 'confirmed') }), [deletion])
  const done = useCallback((keyLeft: boolean) => onDeleted(keyLeft ? t.deletion.doneKeyLeft : t.deletion.done), [onDeleted])
  /** the key on this device, while signing out is being confirmed */
  const [leaving, setLeaving] = useState<{ code: string; deleting: boolean } | null>(null)
  // every way out comes here, also from the screens for failures: the key goes with it
  const signOut = useCallback(
    (keyIsOld = false, midDeletion = false) => {
      const code = keyIsOld ? null : deviceKey(user.uid)
      if (code) setLeaving({ code, deleting: midDeletion })
      else void leave()
    },
    [user.uid],
  )
  return (
    <>
      {deleting ? (
        <DeletionScreen deletion={deletion} start={deleting} onDone={done} onStop={() => setDeleting(null)} onSignOut={(started) => signOut(false, started)} />
      ) : (
        <SignedIn user={user} renderApp={renderApp} deleteAccount={deleteAccount} onSignOut={signOut} />
      )}
      {leaving && <SignOutSheet {...leaving} onSignOut={leave} onClose={() => setLeaving(null)} />}
    </>
  )
}

/** Opens the account's data once the device has its key. */
function SignedIn({
  user,
  renderApp,
  deleteAccount,
  onSignOut,
}: {
  user: User
  renderApp: (account: Account) => ReactNode
  deleteAccount: DeleteAccount
  onSignOut: (keyIsOld?: boolean) => void
}) {
  const { uid, email } = user
  /** undefined while the key saved on this device is being read */
  const [vault, setVault] = useState<Vault | null | undefined>(undefined)
  const access = useMemo(() => keyAccess(uid), [uid])

  useEffect(() => {
    let current = true
    const read = async () => {
      // an interrupted sealing goes on in KeyGate, which finds the key on the device
      const saved = isSealingUnfinished(uid) ? null : await access.findOnDevice()
      if (saved) await dropLeftOfflineCopy(uid)
      if (current) setVault(saved)
    }
    void read()
    return () => {
      current = false
    }
  }, [access, uid])

  const open = useCallback(
    (v: Vault) => {
      // from now on the app opens at once: the old records are sealed
      saveDeviceKey(uid, v.code)
      // changes sealed with a key that has been replaced would open nowhere
      void forgetUnsent(uid, v.keyId)
      setVault(v)
    },
    [uid],
  )

  useEffect(() => {
    if (!vault) return
    // an old version of the app on another device may have written plain records since
    if (navigator.onLine) sealOldRecords(uid, vault).catch((e) => console.warn(e))
    // the key stays on the device: if the account's record of it was lost by mistake, this may be the last copy
    return watchKeyChange(uid, vault.keyId, () => setVault(null))
  }, [uid, vault])

  const opened = useMemo(
    () =>
      vault && {
        store: new EncryptedStore(sealedRecords(uid, vault.keyId), vault, openOutbox(uid, vault.keyId)),
        calendar: calendarAccess(uid, vault),
        encryption: {
          code: vault.code,
          saveToDrive: () => access.saveToDrive(vault),
          reminder: {
            isDue: () => isSpareKeyReminderDue(uid, today()),
            later: () => postponeSpareKeyReminder(uid, today()),
            stop: () => stopSpareKeyReminder(uid),
          },
        },
      },
    [uid, vault, access],
  )

  const signOut = () => onSignOut()
  if (vault === undefined) return <Splash />
  if (!opened) return <KeyGate access={access} onOpen={open} onSignOut={onSignOut} deleteAccount={deleteAccount} />
  return (
    <DataProvider key={vault!.keyId} store={opened.store} onSignOut={signOut}>
      {renderApp({ email, onSignOut: signOut, calendar: opened.calendar, encryption: opened.encryption, deleteAccount })}
    </DataProvider>
  )
}
