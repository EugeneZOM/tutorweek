import { useState } from 'react'
import { useData } from '../data/useData'
import { addDemoData, demoCount, isEmpty, removeDemoData } from '../data/demo'
import type { CalendarAccess } from '../data/googleCalendar'
import { newId } from '../data/store'
import { today } from '../domain/dates'
import type { Break, Subject, SubjectColor } from '../domain/types'
import { confirmAction, cx, toast } from '../ui/format'
import { IconChevronRight, IconPlus, IconSparkles, IconTrash } from '../ui/icons'
import { Button, Card, Empty, Field, Hint, Input, Section, Segmented, Sheet } from '../ui/kit'
import { COLOR_ORDER, SUBJECT_COLORS, SUBJECT_SUGGESTIONS, nextColor } from '../ui/subjectColors'
import { SubjectDot } from './subjects'
import { BackupSection } from './BackupSection'
import { CalendarSection } from './CalendarSection'
import { isStandalone } from '../ui/install'
import { getThemePref, setThemePref, type ThemePref } from '../ui/theme'
import { buildLabel, checkForUpdate, isUpdateReady } from '../ui/pwa'
import { BreakList, BreakSheet } from './breaks'

export interface Account {
  email?: string | null
  onSignOut: () => void
  calendar: CalendarAccess
}

export function SettingsView({ account, cloud, onInstall }: { account?: Account; cloud: boolean; onInstall: () => void }) {
  const { data, store } = useData()
  const [editing, setEditing] = useState<Subject | 'new' | null>(null)
  const [busy, setBusy] = useState(false)
  const [vacation, setVacation] = useState<Break | 'new' | null>(null)
  const [theme, setTheme] = useState<ThemePref>(getThemePref)
  const [checking, setChecking] = useState(false)
  const empty = isEmpty(data)
  const demo = demoCount(data)
  const subjects = [...data.subjects].sort((a, b) => a.name.localeCompare(b.name, 'uk'))

  const usage = (id: string) => {
    const students = new Set(data.schedules.filter((s) => s.subjectId === id).map((s) => s.studentId))
    return students.size
  }

  return (
    <div className="space-y-6">
      <header className="animate-fade-up px-1">
        <div className="text-sm font-medium text-slate-500 dark:text-slate-400">Предмети, відпустка, дані</div>
        <h1 className="text-[28px] leading-tight font-bold tracking-tight">Налаштування</h1>
      </header>

      <Section
        title="Предмети"
        action={
          <Button variant="ghost" size="sm" onClick={() => setEditing('new')}>
            <IconPlus className="h-4 w-4" /> Додати
          </Button>
        }
      >
        {subjects.length === 0 ? (
          <Empty title="Предметів ще немає">Додайте предмети, щоб бачити їх у розкладі й рахувати заробіток окремо по кожному.</Empty>
        ) : (
          <Card className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
            {subjects.map((s) => {
              const n = usage(s.id)
              return (
                <button key={s.id} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition active:bg-slate-50 dark:active:bg-slate-800" onClick={() => setEditing(s)}>
                  <SubjectDot subject={s} className="h-3.5 w-3.5" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{s.name}</span>
                    <span className="text-xs text-slate-500">{n ? `учнів у розкладі: ${n}` : 'поки не використовується'}</span>
                  </span>
                  <IconChevronRight className="h-4 w-4 text-slate-300" />
                </button>
              )
            })}
          </Card>
        )}
      </Section>

      <Section
        title="Моя відпустка"
        action={
          <Button variant="ghost" size="sm" onClick={() => setVacation('new')}>
            <IconPlus className="h-4 w-4" /> Додати
          </Button>
        }
      >
        <BreakList onEdit={setVacation} />
      </Section>

      <Section title="Тестові дані">
        <Card className="space-y-3">
          {demo > 0 ? (
            <>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Зараз у застосунку є <b>тестові дані</b>: вигадані учні, заняття й оплати. Коли надивитесь — видаліть їх і починайте зі своїми учнями.
              </p>
              <Button
                variant="danger"
                className="w-full"
                disabled={busy}
                onClick={async () => {
                  const ok = await confirmAction({
                    title: 'Видалити тестові дані?',
                    message: 'Зникнуть усі вигадані учні, їхні заняття, оплати та предмети-приклади. Ваші власні учні залишаться.',
                    confirmLabel: 'Видалити',
                    danger: true,
                  })
                  if (!ok) return
                  setBusy(true)
                  await removeDemoData(store, data)
                  setBusy(false)
                  toast('Тестові дані видалено')
                }}
              >
                <IconTrash className="h-4 w-4" /> Видалити тестові дані
              </Button>
            </>
          ) : empty ? (
            <>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Хочете спершу роздивитися, як усе працює? Додамо 8 вигаданих учнів з розкладом, оплатами, пакетами, боргами, канікулами й днями народження.
              </p>
              <Button
                variant="primary"
                className="w-full"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  await addDemoData(store, today())
                  setBusy(false)
                  toast('Тестові дані додано')
                }}
              >
                <IconSparkles className="h-4 w-4" /> Додати тестові дані
              </Button>
            </>
          ) : (
            <p className="text-sm leading-relaxed text-slate-500 dark:text-slate-400">
              Тестові дані можна додати лише в порожній застосунок — щоб вони не змішалися з вашими справжніми учнями.
            </p>
          )}
        </Card>
      </Section>

      <CalendarSection access={account?.calendar} />

      <Section title="Оформлення">
        <Segmented
          value={theme}
          onChange={(t) => {
            setTheme(t)
            setThemePref(t)
          }}
          options={[
            { value: 'system', label: '🌓 Авто' },
            { value: 'light', label: '☀️ Світла' },
            { value: 'dark', label: '🌙 Темна' },
          ]}
        />
        <p className="px-1 text-xs text-slate-500 dark:text-slate-400">
          {theme === 'system' ? 'Авто — як на телефоні чи комп’ютері: вдень світла, ввечері темна (якщо так налаштовано).' : 'Тема зберігається для цього пристрою.'}
        </p>
      </Section>

      <Section title="Застосунок на пристрої">
        <Card className="flex items-center gap-3">
          <img src="/icon-192.png" alt="" className="h-11 w-11 rounded-xl" />
          <div className="min-w-0 flex-1">
            <div className="font-semibold">{isStandalone() ? 'Встановлено ✓' : 'Встановіть як програму'}</div>
            <div className="text-xs text-slate-500">iPhone, Android, Mac, Windows</div>
          </div>
          <Button size="sm" onClick={onInstall}>
            Інструкція
          </Button>
        </Card>
        <p className="px-1 text-xs text-slate-500 dark:text-slate-400">
          Поділитися з іншим репетитором: <a className="font-semibold text-indigo-600 dark:text-indigo-400" href="/install">{window.location.host}/install</a>
        </p>
      </Section>

      <BackupSection />

      <Section title="Збереження даних">
        <Card className="space-y-3">
          {cloud ? (
            <>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Дані зберігаються в хмарі й однакові на всіх пристроях, де ви увійшли{account?.email ? ' як ' : ''}
                {account?.email && <b>{account.email}</b>}. Без інтернету все працює — зміни синхронізуються пізніше.
              </p>
              {account && (
                <Button className="w-full" onClick={account.onSignOut}>
                  Вийти з акаунта
                </Button>
              )}
            </>
          ) : (
            <Hint>
              <b>Дані зберігаються лише на цьому пристрої.</b> Щоб бачити ті самі дані на телефоні й комп’ютері, потрібно підключити хмарне збереження з входом через Google.
            </Hint>
          )}
        </Card>
      </Section>

      <div className="space-y-2 pb-2 text-center">
        <p className="text-xs text-slate-400">TutorWeek · версія 0.3 · збірка {buildLabel()}</p>
        <button
          className="text-sm font-semibold text-indigo-600 disabled:opacity-50 dark:text-indigo-400"
          disabled={checking}
          onClick={async () => {
            setChecking(true)
            const found = await checkForUpdate(true)
            // give a freshly found version a moment to download
            if (found && !isUpdateReady()) await new Promise((r) => setTimeout(r, 2500))
            setChecking(false)
            if (!found && !isUpdateReady()) toast('У вас остання версія ✓')
          }}
        >
          {checking ? 'Перевіряю…' : 'Перевірити оновлення'}
        </button>
      </div>

      {vacation && <BreakSheet existing={vacation === 'new' ? undefined : vacation} onClose={() => setVacation(null)} />}
      {editing && <SubjectSheet subject={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function SubjectSheet({ subject, onClose }: { subject?: Subject; onClose: () => void }) {
  const { data, store } = useData()
  const [name, setName] = useState(subject?.name ?? '')
  const [color, setColor] = useState<SubjectColor>(subject?.color ?? nextColor(data.subjects))
  const duplicate = data.subjects.some((s) => s.id !== subject?.id && s.name.toLowerCase() === name.trim().toLowerCase())
  const suggestions = SUBJECT_SUGGESTIONS.filter((s) => !data.subjects.some((x) => x.name.toLowerCase() === s.toLowerCase()))

  const remove = async (close: () => void) => {
    if (!subject) return
    const ok = await confirmAction({
      title: `Видалити «${subject.name}»?`,
      message: 'Заняття та розклад залишаться, просто без предмета.',
      confirmLabel: 'Видалити',
      danger: true,
    })
    if (!ok) return
    for (const s of data.schedules) if (s.subjectId === subject.id) void store.put('schedules', { ...s, subjectId: undefined })
    for (const l of data.lessons) if (l.subjectId === subject.id) void store.put('lessons', { ...l, subjectId: undefined })
    void store.remove('subjects', subject.id)
    toast('Предмет видалено')
    close()
  }

  return (
    <Sheet title={subject ? 'Предмет' : 'Новий предмет'} onClose={onClose}>
      {(close) => (
        <div className="space-y-5">
          <Field label="Назва" hint={duplicate ? <span className="text-rose-600">Такий предмет уже є</span> : undefined}>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Напр.: Математика" />
          </Field>
          {!subject && suggestions.length > 0 && (
            <div className="-mt-2 flex flex-wrap gap-1.5">
              {suggestions.map((s) => (
                <button key={s} type="button" onClick={() => setName(s)} className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 transition active:scale-95 dark:bg-slate-800 dark:text-slate-300">
                  {s}
                </button>
              ))}
            </div>
          )}
          <Field label="Колір">
            <div className="flex flex-wrap gap-2.5">
              {COLOR_ORDER.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={c}
                  className={cx(
                    'h-10 w-10 rounded-full transition-all duration-200 active:scale-90',
                    SUBJECT_COLORS[c].dot,
                    color === c ? 'scale-110 ring-4 ring-slate-900/15 ring-offset-2 dark:ring-white/30 dark:ring-offset-slate-900' : 'opacity-70',
                  )}
                />
              ))}
            </div>
          </Field>
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={!name.trim() || duplicate}
            onClick={() => {
              void store.put('subjects', { ...(subject ?? { id: newId() }), name: name.trim(), color } satisfies Subject)
              toast(subject ? 'Збережено' : 'Предмет додано')
              close()
            }}
          >
            {subject ? 'Зберегти' : 'Додати предмет'}
          </Button>
          {subject && (
            <Button variant="danger" size="sm" className="w-full" onClick={() => remove(close)}>
              <IconTrash className="h-4 w-4" /> Видалити предмет
            </Button>
          )}
        </div>
      )}
    </Sheet>
  )
}
