import { Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from 'react'
import { DataProvider } from './data/DataContext'
import { isFirebaseConfigured } from './data/config'
import { LocalStore } from './data/localStore'
import { demoCount } from './data/demo'
import { useData } from './data/useData'
import { t } from './i18n'
import { useLang } from './i18n/useLang'
import { CalendarReminder } from './screens/CalendarReminder'
import { useCalendarSync } from './screens/useCalendarSync'
import { CalendarOffer } from './screens/CalendarOffer'
import { SpareKeyReminder } from './screens/SpareKeyReminder'
import { DayView } from './screens/DayView'
import { FinanceView } from './screens/FinanceView'
import { SettingsView, type Account } from './screens/SettingsView'
import { StudentForm, StudentsView } from './screens/StudentsView'
import { cx } from './ui/format'
import { datePart } from './domain/dates'
import { IconCalendar, IconChart, IconSettings, IconUsers } from './ui/icons'
import { ConfirmHost, Sheet, ToastHost } from './ui/kit'
import { InstallBanner, InstallGuide, InstallPage } from './screens/InstallGuide'
import { NewStudentChoice } from './screens/NewStudentChoice'
import { PrivacyPage } from './screens/PrivacyPage'
import { TrialBanner } from './screens/TrialBanner'
import { Splash } from './screens/Splash'
import { UpdatePrompt } from './screens/UpdatePrompt'
import { bannerDismissed, detectPlatform, dismissBanner, isStandalone } from './ui/install'

type Tab = 'day' | 'students' | 'finance' | 'settings'

const TABS: { id: Tab; icon: ReactNode }[] = [
  { id: 'day', icon: <IconCalendar className="h-6 w-6" /> },
  { id: 'students', icon: <IconUsers className="h-6 w-6" /> },
  { id: 'finance', icon: <IconChart className="h-6 w-6" /> },
  { id: 'settings', icon: <IconSettings className="h-6 w-6" /> },
]

function Shell({ account }: { account?: Account }) {
  const [tab, setTab] = useState<Tab>('day')
  const [openStudent, setOpenStudent] = useState<string | null>(null)
  const [newStudent, setNewStudent] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const { data, now } = useData()
  const calendar = useCalendarSync(account?.calendar)
  // with demo data around, first ask what kind of student this is
  const addStudent = () => (demoCount(data) > 0 ? setChoosing(true) : setNewStudent(true))
  const today = datePart(now)
  /** the day chosen in the schedule; null is today, whatever day that becomes while the app stays open */
  const [pickedDay, setPickedDay] = useState<string | null>(null)
  if (pickedDay === today) setPickedDay(null)
  const [installOpen, setInstallOpen] = useState(false)
  const [showBanner, setShowBanner] = useState(
    () => !isStandalone() && !bannerDismissed() && ['ios', 'android'].includes(detectPlatform()),
  )

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [tab, openStudent])

  const idx = TABS.findIndex((item) => item.id === tab)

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
        <TrialBanner onRemoved={() => setOpenStudent(null)} />
        {tab === 'day' && account && (
          <div className="mb-4 empty:hidden">
            <CalendarOffer access={account.calendar} onOpen={() => setTab('settings')} />
          </div>
        )}
        {tab === 'day' && account && (
          <div className="mb-4 empty:hidden">
            <SpareKeyReminder encryption={account.encryption} />
          </div>
        )}
        {tab === 'day' && <CalendarReminder calendar={calendar} />}
        <div key={tab + (openStudent ?? '')} className="animate-fade-in">
          {tab === 'day' && (
            <DayView
              date={pickedDay ?? today}
              setDate={setPickedDay}
              onAddStudent={addStudent}
              onOpenStudent={(id) => {
                setOpenStudent(id)
                setTab('students')
              }}
            />
          )}
          {tab === 'settings' && <SettingsView account={account} calendar={calendar} cloud={isFirebaseConfigured} onInstall={() => setInstallOpen(true)} />}
          {tab === 'students' && <StudentsView openId={openStudent} setOpenId={setOpenStudent} onAddStudent={addStudent} />}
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

      <nav className="fixed left-0 right-(--scrollbar-gap) bottom-0 z-40 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="relative mx-auto grid max-w-md grid-cols-4 rounded-[26px] bg-white/80 p-1.5 shadow-[0_8px_32px_-8px_rgb(15_23_42/0.25)] ring-1 ring-slate-900/5 backdrop-blur-xl dark:bg-slate-900/80 dark:ring-white/10">
          <div
            className="absolute inset-y-1.5 left-1.5 w-[calc((100%-0.75rem)/4)] rounded-[20px] bg-indigo-50 transition-transform duration-[400ms] ease-(--ease-spring) dark:bg-indigo-500/15"
            style={{ transform: `translateX(${idx * 100}%)` }}
          />
          {TABS.map((item) => (
            <button
              key={item.id}
              aria-current={tab === item.id ? 'page' : undefined}
              onClick={() => {
                setTab(item.id)
                if (item.id === 'students') setOpenStudent(null)
              }}
              className={cx(
                'relative z-10 flex min-w-0 flex-col items-center gap-0.5 py-2 text-[10.5px] font-semibold tracking-tight transition-colors duration-300',
                tab === item.id ? 'text-indigo-600 dark:text-indigo-300' : 'text-muted',
              )}
            >
              <span className={cx('transition-transform duration-300 ease-(--ease-spring)', tab === item.id && '-translate-y-0.5 scale-110')}>{item.icon}</span>
              {t.tabs[item.id]}
            </button>
          ))}
        </div>
      </nav>

      {choosing && (
        <NewStudentChoice
          onClose={() => setChoosing(false)}
          onProceed={() => {
            setOpenStudent(null)
            setNewStudent(true)
          }}
        />
      )}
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
        <Sheet title={t.install.sheetTitle} subtitle={t.install.sheetSubtitle} onClose={() => setInstallOpen(false)}>
          <InstallGuide />
        </Sheet>
      )}
      <ToastHost />
    </div>
  )
}

// Firebase is most of the code, so it loads only when the app is configured for it
const CloudApp = lazy(() => import('./CloudApp'))

function LocalApp() {
  const store = useMemo(() => new LocalStore(), [])
  return (
    <DataProvider store={store}>
      <Shell />
    </DataProvider>
  )
}

export default function App() {
  // re-renders the whole app when the language is switched
  useLang()
  if (window.location.pathname.startsWith('/install')) return <InstallPage />
  if (window.location.pathname.startsWith('/privacy')) return <PrivacyPage />
  return (
    <>
      {isFirebaseConfigured ? (
        <Suspense fallback={<Splash />}>
          <CloudApp renderApp={(account) => <Shell account={account} />} />
        </Suspense>
      ) : (
        <LocalApp />
      )}
      <UpdatePrompt />
      {/* here, not in the shell: signing out is confirmed on the key screen too */}
      <ConfirmHost />
    </>
  )
}
