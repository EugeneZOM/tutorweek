import { useState } from 'react'
import { useData } from '../data/useData'
import { addDemoData, demoCount, isEmpty } from '../data/demo'
import { confirmRemoveDemo } from './confirmRemoveDemo'
import type { CalendarAccess } from '../data/googleCalendar'
import { newId } from '../data/store'
import { today } from '../domain/dates'
import type { Break, Subject, SubjectColor } from '../domain/types'
import { t } from '../i18n'
import { LanguagePicker } from '../ui/LanguagePicker'
import { Rich } from '../ui/Rich'
import { confirmAction, cx, toast } from '../ui/format'
import { IconChevronRight, IconPlus, IconSparkles, IconTrash } from '../ui/icons'
import { Button, Card, Empty, Field, Hint, Input, Section, Segmented, Sheet, SheetAction } from '../ui/kit'
import { COLOR_ORDER, SUBJECT_COLORS, nextColor } from '../ui/subjectColors'
import { SubjectDot } from './subjects'
import { BackupSection } from './BackupSection'
import { CalendarSection } from './CalendarSection'
import { DeleteAccountSheet, type DeleteAccount } from './DeleteAccountSheet'
import { EncryptionSection, type Encryption } from './EncryptionSection'
import type { CalendarSync } from './useCalendarSync'
import { isStandalone } from '../ui/install'
import { getThemePref, setThemePref, type ThemePref } from '../ui/theme'
import { buildLabel, checkForUpdate, isUpdateReady } from '../ui/pwa'
import { BreakList, BreakSheet } from './breaks'

export interface Account {
  email?: string | null
  onSignOut: () => void
  calendar: CalendarAccess
  encryption: Encryption
  deleteAccount: DeleteAccount
}

export function SettingsView({
  account,
  calendar,
  cloud,
  onInstall,
}: {
  account?: Account
  calendar: CalendarSync
  cloud: boolean
  onInstall: () => void
}) {
  const { data, store, rawStore } = useData()
  const [editing, setEditing] = useState<Subject | 'new' | null>(null)
  const [busy, setBusy] = useState(false)
  const [vacation, setVacation] = useState<Break | 'new' | null>(null)
  const [theme, setTheme] = useState<ThemePref>(getThemePref)
  const [checking, setChecking] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const empty = isEmpty(data)
  const demo = demoCount(data)
  const subjects = [...data.subjects].sort((a, b) => a.name.localeCompare(b.name, t.locale))

  const usage = (id: string) => {
    const students = new Set(data.schedules.filter((s) => s.subjectId === id).map((s) => s.studentId))
    return students.size
  }

  return (
    <div className="space-y-6">
      <header className="animate-fade-up px-1">
        <div className="text-sm font-medium text-muted">{t.settings.subtitle}</div>
        <h1 className="text-[28px] leading-tight font-bold tracking-tight">{t.settings.title}</h1>
      </header>

      <Section title={`🌐 ${t.settings.language}`}>
        <LanguagePicker />
      </Section>

      <Section
        title={t.settings.subjects}
        action={
          <Button variant="ghost" size="sm" onClick={() => setEditing('new')}>
            <IconPlus className="h-4 w-4" /> {t.common.add}
          </Button>
        }
      >
        {subjects.length === 0 ? (
          <Empty title={t.settings.noSubjects}>{t.settings.noSubjectsText}</Empty>
        ) : (
          <Card className="divide-y divide-slate-100 p-0 dark:divide-slate-800">
            {subjects.map((s) => {
              const n = usage(s.id)
              return (
                <button key={s.id} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition active:bg-slate-50 dark:active:bg-slate-800" onClick={() => setEditing(s)}>
                  <SubjectDot subject={s} className="h-3.5 w-3.5" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{s.name}</span>
                    <span className="text-xs text-muted">{n ? t.settings.studentsInSchedule(n) : t.settings.unused}</span>
                  </span>
                  <IconChevronRight className="h-4 w-4 text-slate-300" />
                </button>
              )
            })}
          </Card>
        )}
      </Section>

      <Section
        title={t.settings.vacation}
        action={
          <Button variant="ghost" size="sm" onClick={() => setVacation('new')}>
            <IconPlus className="h-4 w-4" /> {t.common.add}
          </Button>
        }
      >
        <BreakList onEdit={setVacation} />
      </Section>

      <Section title={t.settings.demo}>
        <Card className="space-y-3">
          {demo > 0 ? (
            <>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                <Rich text={t.settings.demoPresent} />
              </p>
              <Button
                variant="danger"
                className="w-full"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  await confirmRemoveDemo(rawStore, data)
                  setBusy(false)
                }}
              >
                <IconTrash className="h-4 w-4" /> {t.settings.removeDemo}
              </Button>
            </>
          ) : empty ? (
            <>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {t.settings.demoOffer}
              </p>
              <Button
                variant="primary"
                className="w-full"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  await addDemoData(store, today())
                  setBusy(false)
                  toast(t.settings.demoAdded)
                }}
              >
                <IconSparkles className="h-4 w-4" /> {t.settings.addDemo}
              </Button>
            </>
          ) : (
            <p className="text-sm leading-relaxed text-muted">
              {t.settings.demoBlocked}
            </p>
          )}
        </Card>
      </Section>

      <CalendarSection calendar={calendar} />

      <Section title={t.settings.appearance}>
        <Segmented
          value={theme}
          onChange={(t) => {
            setTheme(t)
            setThemePref(t)
          }}
          options={[
            { value: 'system', label: t.settings.themes.system },
            { value: 'light', label: t.settings.themes.light },
            { value: 'dark', label: t.settings.themes.dark },
          ]}
        />
        <p className="px-1 text-xs text-muted">
          {theme === 'system' ? t.settings.themeAuto : t.settings.themeSaved}
        </p>
      </Section>

      <Section title={t.settings.app}>
        <Card className="flex items-center gap-3">
          <img src="/icon-192.png" alt="" className="h-11 w-11 rounded-xl" />
          <div className="min-w-0 flex-1">
            <div className="font-semibold">{isStandalone() ? t.settings.installed : t.settings.installIt}</div>
            <div className="text-xs text-muted">iPhone, Android, Mac, Windows</div>
          </div>
          <Button size="sm" onClick={onInstall}>
            {t.settings.instructions}
          </Button>
        </Card>
        <p className="px-1 text-xs text-muted">
          {t.settings.share} <a className="inline-block py-3 font-semibold text-indigo-600 dark:text-indigo-400" href="/install">{window.location.host}/install</a>
        </p>
      </Section>

      <BackupSection />

      {account && <EncryptionSection encryption={account.encryption} />}

      <Section title={t.settings.storage}>
        <Card className="space-y-3">
          {cloud ? (
            <>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                <Rich text={t.settings.cloud(account?.email)} />
              </p>
              {account && (
                <Button
                  className="w-full"
                  onClick={account.onSignOut}
                >
                  {t.settings.signOut}
                </Button>
              )}
            </>
          ) : (
            <Hint>
              <Rich text={t.settings.local} />
            </Hint>
          )}
        </Card>
        {cloud && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1 text-sm">
            <a href="/privacy" className="py-1.5 font-semibold text-indigo-600 dark:text-indigo-400">
              {t.privacy.link}
            </a>
            {account && (
              <button className="py-1.5 font-semibold text-rose-700 dark:text-rose-400" onClick={() => setDeleting(true)}>
                {t.deletion.open}
              </button>
            )}
          </div>
        )}
      </Section>

      <div className="space-y-2 pb-2 text-center">
        <p className="text-xs text-muted">{t.settings.version('0.3', buildLabel())}</p>
        <button
          className="min-h-11 px-2 text-sm font-semibold text-indigo-600 disabled:opacity-50 dark:text-indigo-400"
          disabled={checking}
          onClick={async () => {
            setChecking(true)
            const found = await checkForUpdate(true)
            // give a freshly found version a moment to download
            if (found && !isUpdateReady()) await new Promise((r) => setTimeout(r, 2500))
            setChecking(false)
            if (!found && !isUpdateReady()) toast(t.settings.upToDate)
          }}
        >
          {checking ? t.settings.checking : t.settings.checkUpdates}
        </button>
      </div>

      {vacation && <BreakSheet existing={vacation === 'new' ? undefined : vacation} onClose={() => setVacation(null)} />}
      {deleting && account && <DeleteAccountSheet account={account.deleteAccount} data={data} onClose={() => setDeleting(false)} />}
      {editing && <SubjectSheet subject={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function SubjectSheet({ subject, onClose }: { subject?: Subject; onClose: () => void }) {
  const { data, store } = useData()
  const [name, setName] = useState(subject?.name ?? '')
  const [color, setColor] = useState<SubjectColor>(subject?.color ?? nextColor(data.subjects))
  const duplicate = data.subjects.some((s) => s.id !== subject?.id && s.name.toLowerCase() === name.trim().toLowerCase())
  const suggestions = t.subjectSuggestions.filter((s) => !data.subjects.some((x) => x.name.toLowerCase() === s.toLowerCase()))

  const remove = async (close: () => void) => {
    if (!subject) return
    const ok = await confirmAction({
      title: t.settings.deleteSubjectTitle(subject.name),
      message: t.settings.deleteSubjectText,
      confirmLabel: t.common.delete,
      danger: true,
    })
    if (!ok) return
    for (const s of data.schedules) if (s.subjectId === subject.id) void store.put('schedules', { ...s, subjectId: undefined })
    for (const l of data.lessons) if (l.subjectId === subject.id) void store.put('lessons', { ...l, subjectId: undefined })
    for (const g of data.goals) if (g.subjectId === subject.id) void store.put('goals', { ...g, subjectId: undefined })
    void store.remove('subjects', subject.id)
    toast(t.settings.subjectDeleted)
    close()
  }

  return (
    <Sheet title={subject ? t.common.subject : t.settings.newSubject} onClose={onClose}>
      {(close) => (
        <div className="space-y-5">
          <Field label={t.settings.subjectName} hint={duplicate ? <span className="text-rose-700 dark:text-rose-400">{t.settings.duplicate}</span> : undefined}>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t.settings.subjectPlaceholder} />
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
          <Field label={t.settings.color}>
            <div className="flex flex-wrap gap-2.5">
              {COLOR_ORDER.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={color === c}
                  onClick={() => setColor(c)}
                  aria-label={t.settings.colors[c]}
                  className={cx(
                    'h-10 w-10 rounded-full transition-all duration-200 active:scale-90',
                    SUBJECT_COLORS[c].dot,
                    color === c ? 'scale-110 ring-4 ring-slate-900/15 ring-offset-2 dark:ring-white/30 dark:ring-offset-slate-900' : 'opacity-70',
                  )}
                />
              ))}
            </div>
          </Field>
          <SheetAction>
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={!name.trim() || duplicate}
              onClick={() => {
                void store.put('subjects', { ...(subject ?? { id: newId() }), name: name.trim(), color } satisfies Subject)
                toast(subject ? t.common.saved : t.settings.subjectAdded)
                close()
              }}
            >
              {subject ? t.common.save : t.settings.addSubject}
            </Button>
          </SheetAction>
          {subject && (
            <Button variant="danger" size="sm" className="w-full" onClick={() => remove(close)}>
              <IconTrash className="h-4 w-4" /> {t.settings.deleteSubject}
            </Button>
          )}
        </div>
      )}
    </Sheet>
  )
}
