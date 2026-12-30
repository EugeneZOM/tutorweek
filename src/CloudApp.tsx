import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { User } from 'firebase/auth'
import { DataProvider } from './data/DataContext'
import { saveDeviceKey } from './data/deviceKey'
import { EncryptedStore } from './data/encryptedStore'
import { calendarAccess, dropLeftOfflineCopy, keyAccess, sealOldRecords, sealedRecords, signIn, signOutUser, watchKeyChange, watchUser } from './data/firebase'
import { isSpareKeyReminderDue, postponeSpareKeyReminder, stopSpareKeyReminder } from './data/spareKey'
import type { Vault } from './data/vault'
import { today } from './domain/dates'
import { t } from './i18n'
import { KeyGate } from './screens/KeyGate'
import type { Account } from './screens/SettingsView'
import { Splash } from './screens/Splash'
import { isStandalone } from './ui/install'
import { Button } from './ui/kit'
import { LanguagePicker } from './ui/LanguagePicker'

export default function CloudApp({ renderApp }: { renderApp: (account: Account) => ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => watchUser(setUser), [])
  if (user === undefined) return <Splash />
  if (!user) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-8 px-6 text-center">
        <div className="animate-fade-up">
          <img src="/icon-192.png" alt="" className="mx-auto h-20 w-20 rounded-[22px] shadow-xl shadow-indigo-500/30" />
          <h1 className="mt-5 text-3xl font-bold tracking-tight">TutorWeek</h1>
          <p className="mt-2 text-muted">{t.login.tagline}</p>
        </div>
        <Button variant="primary" size="lg" className="w-full max-w-xs animate-fade-up [animation-delay:120ms]" onClick={() => signIn().catch((e) => setError(String(e?.message ?? e)))}>
          {t.login.google}
        </Button>
        <p className="max-w-xs text-xs text-muted">{t.login.why}</p>
        {!isStandalone() && (
          <a href="/install" className="text-sm font-semibold text-indigo-600 dark:text-indigo-400">
            {t.login.howToInstall}
          </a>
        )}
        {error && <p className="text-sm text-rose-700 dark:text-rose-400">{t.login.failed}</p>}
        <div className="w-full max-w-60">
          <LanguagePicker size="sm" />
        </div>
      </div>
    )
  }
  return <SignedIn key={user.uid} user={user} renderApp={renderApp} />
}

const signOut = () => void signOutUser()

/** Opens the account's data once the device has its key. */
function SignedIn({ user, renderApp }: { user: User; renderApp: (account: Account) => ReactNode }) {
  const { uid, email } = user
  /** undefined while the key saved on this device is being read */
  const [vault, setVault] = useState<Vault | null | undefined>(undefined)
  const access = useMemo(() => keyAccess(uid), [uid])

  useEffect(() => {
    let current = true
    const read = async () => {
      const saved = await access.findOnDevice()
      if (saved) await dropLeftOfflineCopy()
      if (current) setVault(saved)
    }
    void read()
    return () => {
      current = false
    }
  }, [access])

  const open = useCallback(
    (v: Vault) => {
      // only now: a device with a key opens at once, so its old records must be sealed already
      saveDeviceKey(uid, v.code)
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
        store: new EncryptedStore(sealedRecords(uid), vault),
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

  if (vault === undefined) return <Splash />
  if (!opened) return <KeyGate access={access} onOpen={open} onSignOut={signOut} />
  return (
    <DataProvider key={vault!.keyId} store={opened.store} onSignOut={signOut}>
      {renderApp({ email, onSignOut: signOut, calendar: opened.calendar, encryption: opened.encryption })}
    </DataProvider>
  )
}
