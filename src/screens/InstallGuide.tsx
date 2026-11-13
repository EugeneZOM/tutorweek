import { useEffect, useState, type ReactNode } from 'react'
import { cx, toast } from '../ui/format'
import { IconCheck, IconPlus } from '../ui/icons'
import { Button, Card, Segmented } from '../ui/kit'
import { canPromptInstall, detectBrowser, detectPlatform, isStandalone, onInstallAvailabilityChange, promptInstall, type Platform } from '../ui/install'

/** Inline icons that look like the buttons the user has to find on screen. */
const ShareIcon = () => (
  <span className="mx-0.5 inline-flex h-6 w-6 translate-y-1.5 items-center justify-center rounded-md bg-sky-100 text-sky-600 dark:bg-sky-950 dark:text-sky-300">
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
    </svg>
  </span>
)
const AddSquareIcon = () => (
  <span className="mx-0.5 inline-flex h-6 w-6 translate-y-1.5 items-center justify-center rounded-md bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M12 8v8M8 12h8" />
    </svg>
  </span>
)
const DotsIcon = ({ vertical = true }: { vertical?: boolean }) => (
  <span className="mx-0.5 inline-flex h-6 w-6 translate-y-1.5 items-center justify-center rounded-md bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
    <svg viewBox="0 0 24 24" className={cx('h-4 w-4', !vertical && 'rotate-90')} fill="currentColor">
      <circle cx="12" cy="5" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="12" cy="19" r="2" />
    </svg>
  </span>
)
const InstallIcon = () => (
  <span className="mx-0.5 inline-flex h-6 w-6 translate-y-1.5 items-center justify-center rounded-md bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="14" rx="2" />
      <path d="M12 8v6M9 11l3 3 3-3M8 21h8" />
    </svg>
  </span>
)
const B = ({ children }: { children: ReactNode }) => <b className="font-semibold text-slate-900 dark:text-white">{children}</b>

interface Guide {
  title: string
  browser?: string
  steps: ReactNode[]
}

const GUIDES: Record<Platform, Guide[]> = {
  ios: [
    {
      title: 'iPhone та iPad',
      browser: 'Safari або Chrome',
      steps: [
        <>Відкрийте цю сторінку в <B>Safari</B> (або Chrome).</>,
        <>Натисніть <B>«Поділитися»</B> <ShareIcon /> — внизу екрана на iPhone, вгорі праворуч на iPad.</>,
        <>Прогорніть список і оберіть <B>«На початковий екран»</B> <AddSquareIcon />.</>,
        <>Якщо є перемикач <B>«Відкривати як вебпрограму»</B> — залиште його увімкненим. Натисніть <B>«Додати»</B>.</>,
        <>Відкривайте <B>«Репетитор»</B> іконкою на головному екрані й увійдіть через Google уже там.</>,
      ],
    },
  ],
  android: [
    {
      title: 'Android',
      browser: 'Chrome',
      steps: [
        <>Відкрийте цю сторінку в <B>Chrome</B>.</>,
        <>Натисніть меню <DotsIcon /> праворуч угорі.</>,
        <>Оберіть <B>«Встановити застосунок»</B> або <B>«Додати на головний екран»</B> → <B>«Встановити»</B>.</>,
        <>Іконка <B>«Репетитор»</B> з’явиться на головному екрані та серед програм.</>,
      ],
    },
    {
      title: 'Samsung Internet',
      steps: [
        <>Натисніть меню <B>≡</B> внизу екрана.</>,
        <>Оберіть <B>«Додати сторінку на»</B> → <B>«Головний екран»</B>.</>,
      ],
    },
  ],
  mac: [
    {
      title: 'Safari',
      browser: 'macOS Sonoma і новіші',
      steps: [
        <>У меню <B>«Файл»</B> оберіть <B>«Додати в Dock…»</B> (або <ShareIcon /> → <B>«Додати в Dock»</B>).</>,
        <>Натисніть <B>«Додати»</B> — застосунок з’явиться в Dock і в папці «Програми».</>,
      ],
    },
    {
      title: 'Chrome',
      steps: [
        <>Натисніть значок встановлення <InstallIcon /> праворуч в адресному рядку.</>,
        <>Або меню <DotsIcon /> → <B>«Трансляція, збереження й надсилання»</B> → <B>«Установити сторінку як застосунок»</B>.</>,
        <>Підтвердьте <B>«Установити»</B>.</>,
      ],
    },
    {
      title: 'Edge',
      steps: [
        <>Меню <DotsIcon vertical={false} /> → <B>«Програми»</B> → <B>«Установити цей сайт як програму»</B>.</>,
      ],
    },
  ],
  windows: [
    {
      title: 'Microsoft Edge',
      steps: [
        <>Натисніть значок програми <InstallIcon /> в адресному рядку → <B>«Установити»</B>.</>,
        <>Або меню <DotsIcon vertical={false} /> → <B>«Програми»</B> → <B>«Установити цей сайт як програму»</B>.</>,
        <>Застосунок з’явиться в меню <B>«Пуск»</B>; його можна закріпити на панелі завдань.</>,
      ],
    },
    {
      title: 'Chrome',
      steps: [
        <>Натисніть значок встановлення <InstallIcon /> праворуч в адресному рядку → <B>«Установити»</B>.</>,
        <>Або меню <DotsIcon /> → <B>«Трансляція, збереження й надсилання»</B> → <B>«Установити сторінку як застосунок»</B>.</>,
      ],
    },
  ],
}

const PLATFORM_OPTIONS: { value: Platform; label: string }[] = [
  { value: 'ios', label: 'iPhone' },
  { value: 'android', label: 'Android' },
  { value: 'mac', label: 'Mac' },
  { value: 'windows', label: 'Windows' },
]

function useCanPrompt() {
  const [can, setCan] = useState(canPromptInstall)
  useEffect(() => onInstallAvailabilityChange(() => setCan(canPromptInstall())), [])
  return can
}

export function InstallGuide() {
  const detected = detectPlatform()
  const [platform, setPlatform] = useState<Platform>(detected)
  const canPrompt = useCanPrompt()
  const installed = isStandalone()
  const browser = detectBrowser()

  if (installed) {
    return (
      <Card className="flex items-center gap-3">
        <span className="flex h-10 w-10 animate-pop items-center justify-center rounded-full bg-emerald-500 text-white">
          <IconCheck className="h-5 w-5" strokeWidth={2.6} />
        </span>
        <div>
          <div className="font-semibold">Застосунок уже встановлено</div>
          <div className="text-sm text-slate-500">Ви відкрили його як програму — все готово.</div>
        </div>
      </Card>
    )
  }

  const guides = GUIDES[platform]
  return (
    <div className="space-y-4">
      {canPrompt && (
        <Card className="space-y-3 bg-linear-to-br from-indigo-500 to-violet-600 text-white ring-0!">
          <div className="font-semibold">Можна встановити одним натисканням</div>
          <button
            onClick={async () => {
              if (await promptInstall()) toast('Застосунок встановлено')
            }}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-white text-[15px] font-semibold text-indigo-700 transition active:scale-[0.97]"
          >
            <IconPlus className="h-5 w-5" /> Встановити «Репетитор»
          </button>
        </Card>
      )}

      <Segmented value={platform} onChange={setPlatform} options={PLATFORM_OPTIONS} />

      {platform === 'ios' && detected === 'ios' && browser === 'firefox' && (
        <div className="rounded-2xl bg-amber-50 p-3.5 text-[13px] text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
          У Firefox на iPhone встановлення недоступне — відкрийте сторінку в Safari.
        </div>
      )}

      <div key={platform} className="space-y-3">
        {guides.map((g, gi) => (
          <Card key={g.title} delay={gi} className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-bold">{g.title}</h3>
              {g.browser && <span className="text-xs text-slate-500">{g.browser}</span>}
            </div>
            <ol className="space-y-3">
              {g.steps.map((s, i) => (
                <li key={i} className="flex gap-3 text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
                  <span className="flex h-6 w-6 shrink-0 translate-y-0.5 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">{i + 1}</span>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
          </Card>
        ))}
      </div>

      <Card className="space-y-2">
        <h3 className="font-bold">Навіщо встановлювати?</h3>
        <ul className="space-y-1.5 text-sm text-slate-600 dark:text-slate-300">
          <li>📱 Іконка на головному екрані — відкривається як звичайна програма, без адресного рядка.</li>
          <li>✈️ Працює без інтернету — зміни синхронізуються, щойно з’явиться зв’язок.</li>
          <li>🔄 Оновлюється сама, без App Store чи Google Play.</li>
          <li>🆓 Безкоштовно і без реклами.</li>
        </ul>
      </Card>
    </div>
  )
}

/** Public page at /install — no sign-in needed, can be shared with other tutors. */
export function InstallPage() {
  return (
    <div className="mx-auto min-h-dvh max-w-lg px-4 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))]">
      <header className="mb-6 flex animate-fade-up items-center gap-4">
        <img src="/icon-192.png" alt="" className="h-16 w-16 rounded-[18px] shadow-lg shadow-indigo-500/30" />
        <div>
          <h1 className="text-2xl leading-tight font-bold tracking-tight">Як встановити «Репетитор»</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">На телефон чи комп’ютер — без App Store</p>
        </div>
      </header>
      <InstallGuide />
      <a
        href="/"
        className="mt-6 flex min-h-14 w-full items-center justify-center rounded-2xl bg-linear-to-b from-indigo-500 to-indigo-600 text-base font-semibold text-white shadow-md shadow-indigo-500/25 transition active:scale-[0.97]"
      >
        Відкрити застосунок
      </a>
    </div>
  )
}

/** Small dismissible hint on phones when the app runs in a browser tab. */
export function InstallBanner({ onOpen, onDismiss }: { onOpen: () => void; onDismiss: () => void }) {
  return (
    <div className="flex animate-fade-up items-center gap-3 rounded-3xl bg-white p-3 pl-4 shadow-sm ring-1 ring-slate-900/5 dark:bg-slate-900 dark:ring-white/5">
      <img src="/icon-192.png" alt="" className="h-10 w-10 rounded-xl" />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">Встановіть на головний екран</div>
        <div className="text-xs text-slate-500">Відкривається як програма, працює без інтернету</div>
      </div>
      <Button variant="primary" size="sm" onClick={onOpen}>
        Як?
      </Button>
      <button onClick={onDismiss} className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition active:scale-90" aria-label="Сховати">
        ✕
      </button>
    </div>
  )
}
