import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { User } from 'firebase/auth'
import { DataProvider } from './data/DataContext'
import { FirestoreStore, isFirebaseConfigured, signIn, signOutUser, watchUser } from './data/firebase'
import { LocalStore } from './data/localStore'
import { DayView } from './screens/DayView'
import { FinanceView } from './screens/FinanceView'
import { SettingsView, type Account } from './screens/SettingsView'
import { StudentForm, StudentsView } from './screens/StudentsView'
import { cx } from './ui/format'
import { today } from './domain/dates'
import { IconCalendar, IconChart, IconSettings, IconUsers } from './ui/icons'
import { Button, ConfirmHost, Sheet, ToastHost } from './ui/kit'
import { InstallBanner, InstallGuide, InstallPage } from './screens/InstallGuide'
import { UpdatePrompt } from './screens/UpdatePrompt'
import { bannerDismissed, detectPlatform, dismissBanner, isStandalone } from './ui/install'

type Tab = 'day' | 'students' | 'finance' | 'settings'

const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
  { id: 'day', label: 'Розклад', icon: <IconCalendar className="h-6 w-6" /> },
  { id: 'students', label: 'Учні', icon: <IconUsers className="h-6 w-6" /> },
  { id: 'finance', label: 'Фінанси', icon: <IconChart className="h-6 w-6" /> },
  { id: 'settings', label: 'Налаштування', icon: <IconSettings className="h-6 w-6" /> },
]

function Shell({ account }: { account?: Account }) {
  const [tab, setTab] = useState<Tab>('day')
  const [openStudent, setOpenStudent] = useState<string | null>(null)
  const [newStudent, setNewStudent] = useState(false)
  const [dayDate, setDayDate] = useState(today)
  const [installOpen, setInstallOpen] = useState(false)
  const [showBanner, setShowBanner] = useState(
    () => !isStandalone() && !bannerDismissed() && ['ios', 'android'].includes(detectPlatform()),
  )

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [tab, openStudent])

  const idx = TABS.findIndex((t) => t.id === tab)

  return (
    <div className="mx-auto min-h-dvh max-w-lg">
      <main className="px-4 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-[calc(7rem+env(safe-area-inset-bottom))]">
        {tab === 'day' && showBanner && (
          <div className="mb-4">
            <InstallBanner
              onOpen={() => setInstallOpen(true)}
              onDismiss={() => {
                dismissBanner()
                setShowBanner(false)
              }}
            />
          </div>
        )}
        <div key={tab + (openStudent ?? '')} className="animate-fade-in">
          {tab === 'day' && (
            <DayView
              date={dayDate}
              setDate={setDayDate}
              onAddStudent={() => setNewStudent(true)}
              onOpenStudent={(id) => {
                setOpenStudent(id)
                setTab('students')
              }}
            />
          )}
          {tab === 'settings' && <SettingsView account={account} cloud={isFirebaseConfigured} onInstall={() => setInstallOpen(true)} />}
          {tab === 'students' && <StudentsView openId={openStudent} setOpenId={setOpenStudent} onAddStudent={() => setNewStudent(true)} />}
          {tab === 'finance' && (
            <FinanceView
              onOpenStudent={(id) => {
                setOpenStudent(id)
                setTab('students')
              }}
            />
          )}
        </div>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="relative mx-auto grid max-w-md grid-cols-4 rounded-[26px] bg-white/80 p-1.5 shadow-[0_8px_32px_-8px_rgb(15_23_42/0.25)] ring-1 ring-slate-900/5 backdrop-blur-xl dark:bg-slate-900/80 dark:ring-white/10">
          <div
            className="absolute inset-y-1.5 left-1.5 w-[calc((100%-0.75rem)/4)] rounded-[20px] bg-indigo-50 transition-transform duration-[400ms] ease-(--ease-spring) dark:bg-indigo-500/15"
            style={{ transform: `translateX(${idx * 100}%)` }}
          />
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setTab(t.id)
                if (t.id === 'students') setOpenStudent(null)
              }}
              className={cx(
                'relative z-10 flex min-w-0 flex-col items-center gap-0.5 py-2 text-[10.5px] font-semibold tracking-tight transition-colors duration-300',
                tab === t.id ? 'text-indigo-600 dark:text-indigo-300' : 'text-slate-400',
              )}
            >
              <span className={cx('transition-transform duration-300 ease-(--ease-spring)', tab === t.id && '-translate-y-0.5 scale-110')}>{t.icon}</span>
              {t.label}
            </button>
          ))}
        </div>
      </nav>

      {newStudent && (
        <StudentForm
          onClose={() => setNewStudent(false)}
          onCreated={(id) => {
            setOpenStudent(id)
            setTab('students')
          }}
        />
      )}
      {installOpen && (
        <Sheet title="Встановити на пристрій" subtitle="Щоб відкривати як звичайну програму" onClose={() => setInstallOpen(false)}>
          <InstallGuide />
        </Sheet>
      )}
      <ToastHost />
      <ConfirmHost />
    </div>
  )
}

function LocalApp() {
  const store = useMemo(() => new LocalStore(), [])
  return (
    <DataProvider store={store}>
      <Shell />
    </DataProvider>
  )
}

function CloudApp() {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => watchUser(setUser), [])
  const store = useMemo(() => (user ? new FirestoreStore(user.uid) : null), [user])

  if (user === undefined) return <Splash />
  if (!user || !store) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-8 px-6 text-center">
        <div className="animate-fade-up">
          <img src="/icon-192.png" alt="" className="mx-auto h-20 w-20 rounded-[22px] shadow-xl shadow-indigo-500/30" />
          <h1 className="mt-5 text-3xl font-bold tracking-tight">TutorWeek</h1>
          <p className="mt-2 text-slate-500">Розклад, оплати й заробіток — в одному місці</p>
        </div>
        <Button variant="primary" size="lg" className="w-full max-w-xs animate-fade-up [animation-delay:120ms]" onClick={() => signIn().catch((e) => setError(String(e?.message ?? e)))}>
          Увійти через Google
        </Button>
        <p className="max-w-xs text-xs text-slate-400">Вхід потрібен, щоб дані були однакові на телефоні й комп’ютері.</p>
        {!isStandalone() && (
          <a href="/install" className="text-sm font-semibold text-indigo-600 dark:text-indigo-400">
            📲 Як встановити на телефон чи комп’ютер →
          </a>
        )}
        {error && <p className="text-sm text-rose-600">Не вдалося увійти. Спробуйте ще раз.</p>}
      </div>
    )
  }
  return (
    <DataProvider key={user.uid} store={store}>
      <Shell account={{ email: user.email, onSignOut: () => void signOutUser() }} />
    </DataProvider>
  )
}

export function Splash() {
  return (
    <div className="flex h-dvh items-center justify-center">
      <img src="/icon-192.png" alt="" className="h-16 w-16 animate-pulse rounded-[18px]" />
    </div>
  )
}

export default function App() {
  if (window.location.pathname.startsWith('/install')) return <InstallPage />
  return (
    <>
      {isFirebaseConfigured ? <CloudApp /> : <LocalApp />}
      <UpdatePrompt />
    </>
  )
}
