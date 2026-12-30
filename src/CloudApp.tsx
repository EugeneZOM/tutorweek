import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { User } from 'firebase/auth'
import { DataProvider } from './data/DataContext'
import { FirestoreStore, calendarAccess, signIn, signOutUser, watchUser } from './data/firebase'
import { t } from './i18n'
import type { Account } from './screens/SettingsView'
import { Splash } from './screens/Splash'
import { isStandalone } from './ui/install'
import { Button } from './ui/kit'
import { LanguagePicker } from './ui/LanguagePicker'

export default function CloudApp({ renderApp }: { renderApp: (account: Account) => ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => watchUser(setUser), [])
  const store = useMemo(() => (user ? new FirestoreStore(user.uid) : null), [user])

  const calendar = useMemo(() => (user ? calendarAccess(user.uid) : null), [user])

  if (user === undefined) return <Splash />
  if (!user || !store || !calendar) {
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
  return (
    <DataProvider key={user.uid} store={store} onSignOut={() => void signOutUser()}>
      {renderApp({ email: user.email, onSignOut: () => void signOutUser(), calendar })}
    </DataProvider>
  )
}
