import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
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
import { SettingsView, type Account, type SettingsPart } from './screens/SettingsView'
import { StudentForm, StudentsView } from './screens/StudentsView'
import { datePart } from './domain/dates'
import { ConfirmHost, Sheet, ToastHost } from './ui/kit'
import { InstallBanner, InstallGuide, InstallPage } from './screens/InstallGuide'
import { OfflineNote } from './screens/OfflineNote'
import { NewStudentChoice } from './screens/NewStudentChoice'
import { PrivacyPage } from './screens/PrivacyPage'
import { TabBar, type Tab } from './screens/TabBar'
import { TrialBanner } from './screens/TrialBanner'
import { Splash } from './screens/Splash'
import { UpdatePrompt } from './screens/UpdatePrompt'
import { bannerDismissed, detectPlatform, dismissBanner, isStandalone } from './ui/install'

function Shell({ account }: { account?: Account }) {
  const [tab, setTab] = useState<Tab>('day')
  /** part of the settings to open on the way there */
  const [settingsPart, setSettingsPart] = useState<SettingsPart>()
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
  const page = tab + (openStudent ?? '')
  const [shown, setShown] = useState({ page, tab, student: openStudent, enter: 'animate-fade-in' })
  if (shown.page !== page) {
    // a student's page comes over the one it was opened from, and goes back the way it came
    const deeper = tab === 'students' && !!openStudent
    const back = tab === 'students' && !openStudent && shown.tab === 'students' && !!shown.student
    setShown({ page, tab, student: openStudent, enter: deeper ? 'animate-slide-from-right' : back ? 'animate-slide-from-left' : 'animate-fade-in' })
  }
  const [installOpen, setInstallOpen] = useState(false)
  const [showBanner, setShowBanner] = useState(
    () => !isStandalone() && !bannerDismissed() && ['ios', 'android'].includes(detectPlatform()),
  )

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [tab, openStudent])

  return (
    <div className="mx-auto min-h-dvh max-w-lg">
      {/* a page pulled sideways by a swipe must not make the screen scroll sideways */}
      <main className="overflow-x-clip px-4 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-[calc(7rem+env(safe-area-inset-bottom))]">
        <OfflineNote />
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
            <CalendarOffer access={account.calendar} onOpen={() => (setSettingsPart('calendar'), setTab('settings'))} />
          </div>
        )}
        {tab === 'day' && account && (
          <div className="mb-4 empty:hidden">
            <SpareKeyReminder encryption={account.encryption} />
          </div>
        )}
        {tab === 'day' && <CalendarReminder calendar={calendar} />}
        <div key={page} className={shown.enter}>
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
          {tab === 'settings' && <SettingsView initial={settingsPart} account={account} calendar={calendar} cloud={isFirebaseConfigured} onInstall={() => setInstallOpen(true)} />}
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

      <TabBar
        tab={tab}
        onSelect={(next) => {
          setTab(next)
          setSettingsPart(undefined)
          if (next === 'students') setOpenStudent(null)
        }}
      />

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
