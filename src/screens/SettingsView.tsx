import { useState, type ReactNode } from 'react'
import { useData } from '../data/useData'
import { addDemoData, demoCount, isEmpty } from '../data/demo'
import { confirmRemoveDemo } from './confirmRemoveDemo'
import type { CalendarAccess } from '../data/googleCalendar'
import { newId } from '../data/store'
import { lastBackupDate } from '../data/backup'
import { formatDayShortDated, formatRange, today } from '../domain/dates'
import { daysUntil } from '../domain/people'
import type { Break, Subject, SubjectColor } from '../domain/types'
import { t } from '../i18n'
import { LanguagePicker } from '../ui/LanguagePicker'
import { Rich } from '../ui/Rich'
import { confirmAction, cx, toast } from '../ui/format'
import { IconChevronRight, IconPlus, IconSparkles, IconTrash } from '../ui/icons'
import { Button, Card, Empty, Field, Hint, Input, Section, Segmented, Sheet, SheetAction, Warning } from '../ui/kit'
import { RowList } from '../ui/RowList'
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

/** What can be opened from the settings. */
export type SettingsPart = 'subjects' | 'vacation' | 'calendar' | 'backup' | 'protection' | 'account' | 'demo'

export function SettingsView({
  account,
  calendar,
  cloud,
  initial,
  onInstall,
}: {
  account?: Account
  calendar: CalendarSync
  cloud: boolean
  /** opened at once */
  initial?: SettingsPart
  onInstall: () => void
}) {
  const { data, store, rawStore } = useData()
  const [open, setOpen] = useState<SettingsPart | null>(initial ?? null)
  const [editing, setEditing] = useState<Subject | 'new' | null>(null)
  const [busy, setBusy] = useState(false)
  const [vacation, setVacation] = useState<Break | 'new' | null>(null)
  const [theme, setTheme] = useState<ThemePref>(getThemePref)
  const [checking, setChecking] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const empty = isEmpty(data)
  const demo = demoCount(data)
  const subjects = [...data.subjects].sort((a, b) => a.name.localeCompare(b.name, t.locale))
  const now = today()
  const [ownBreak] = data.breaks.filter((b) => !b.studentId && b.to >= now).sort((a, b) => a.from.localeCompare(b.from))
  // read on every render: a copy may have been saved in the sheet
  const lastCopy = lastBackupDate()
  const copyDue = data.students.length > 0 && (!lastCopy || -daysUntil(now, lastCopy) > 30)
  const close = () => setOpen(null)

  const usage = (id: string) => {
    const students = new Set(data.schedules.filter((s) => s.subjectId === id).map((s) => s.studentId))
    return students.size
  }

  const checkUpdates = async () => {
    setChecking(true)
    const found = await checkForUpdate(true)
    // give a freshly found version a moment to download
    if (found && !isUpdateReady()) await new Promise((r) => setTimeout(r, 2500))
    setChecking(false)
    if (!found && !isUpdateReady()) toast(t.settings.upToDate)
  }

  return (
    <div className="space-y-6">
      <header className="animate-fade-up px-1">
        <div className="text-sm font-medium text-muted">{t.settings.subtitle}</div>
        <h1 className="text-[28px] leading-tight font-bold tracking-tight">{t.settings.title}</h1>
      </header>

      <Section title={t.settings.groups.teaching}>
        <Rows>
          <Row title={t.settings.subjects} value={subjects.length > 0 ? subjects.map((s) => s.name).join(', ') : t.settings.noSubjects} onClick={() => setOpen('subjects')} />
          <Row title={t.settings.vacation} value={ownBreak ? formatRange(ownBreak.from, ownBreak.to) : t.settings.noVacation} onClick={() => setOpen('vacation')} />
          <Row
            title={t.calendar.title}
            value={calendar.error ?? (calendar.enabled && calendar.changed ? t.calendar.behind : calendar.enabled ? t.settings.calendarOn : t.settings.calendarOff)}
            alert={!!calendar.error || (calendar.enabled && calendar.changed)}
            onClick={() => setOpen('calendar')}
          />
        </Rows>
      </Section>

      <Section title={t.settings.groups.look}>
        <Card className="space-y-4">
          <Field label={t.settings.languageLabel}>
            <LanguagePicker />
          </Field>
          <Field label={t.settings.theme} hint={theme === 'system' ? t.settings.themeAuto : t.settings.themeSaved}>
            <Segmented
              value={theme}
              onChange={(next) => {
                setTheme(next)
                setThemePref(next)
              }}
              options={[
                { value: 'system', label: t.settings.themes.system },
                { value: 'light', label: t.settings.themes.light },
                { value: 'dark', label: t.settings.themes.dark },
              ]}
            />
          </Field>
        </Card>
      </Section>

      <Section title={t.settings.groups.data}>
        <Rows>
          <Row title={t.backup.title} value={lastCopy ? t.settings.lastCopy(formatDayShortDated(lastCopy)) : t.backup.never} alert={copyDue} onClick={() => setOpen('backup')} />
          {account && <Row title={t.key.section} value={t.settings.protectionValue} onClick={() => setOpen('protection')} />}
        </Rows>
        {copyDue && <Warning>{t.backup.monthly}</Warning>}
        {!cloud && (
          <Hint>
            <Rich text={t.settings.local} />
          </Hint>
        )}
      </Section>

      {account && (
        <Section title={t.settings.groups.account}>
          <Rows>
            <Row title={account.email ?? t.settings.groups.account} value={t.settings.accountValue} onClick={() => setOpen('account')} />
          </Rows>
        </Section>
      )}

      <Section title={t.settings.groups.about}>
        <Rows>
          <Row title={isStandalone() ? t.settings.installed : t.settings.installIt} value="iPhone, Android, Mac, Windows" onClick={onInstall} />
          <Row title={t.settings.share} value={`${window.location.host}/install`} href="/install" />
          <Row title={t.settings.demo} value={demo > 0 ? t.settings.demoOn : t.settings.demoOff} onClick={() => setOpen('demo')} />
          {cloud && <Row title={t.privacy.link} href="/privacy" />}
          <Row title={checking ? t.settings.checking : t.settings.checkUpdates} value={t.settings.version('0.3', buildLabel())} disabled={checking} onClick={() => void checkUpdates()} />
        </Rows>
      </Section>

      {open === 'subjects' && (
        <Sheet title={t.settings.subjects} onClose={close}>
          <div className="space-y-4">
            <RowList card items={subjects} className="overflow-hidden rounded-3xl divide-y divide-slate-100 dark:divide-slate-800" empty={<Empty title={t.settings.noSubjects}>{t.settings.noSubjectsText}</Empty>}>
              {(s) => {
                const n = usage(s.id)
                return <Row icon={<SubjectDot subject={s} className="h-3.5 w-3.5" />} title={s.name} value={n ? t.settings.studentsInSchedule(n) : t.settings.unused} onClick={() => setEditing(s)} />
              }}
            </RowList>
            <Button className="w-full" onClick={() => setEditing('new')}>
              <IconPlus className="h-4 w-4" /> {t.settings.addSubject}
            </Button>
          </div>
        </Sheet>
      )}
      {open === 'vacation' && (
        <Sheet title={t.settings.vacation} onClose={close}>
          <div className="space-y-4">
            <BreakList onEdit={setVacation} />
            <Button className="w-full" onClick={() => setVacation('new')}>
              <IconPlus className="h-4 w-4" /> {t.common.add}
            </Button>
          </div>
        </Sheet>
      )}
      {open === 'calendar' && (
        <Sheet title={t.calendar.title} onClose={close}>
          <CalendarSection calendar={calendar} />
        </Sheet>
      )}
      {open === 'backup' && (
        <Sheet title={t.backup.title} onClose={close}>
          <BackupSection />
        </Sheet>
      )}
      {open === 'protection' && account && (
        <Sheet title={t.key.section} onClose={close}>
          <EncryptionSection encryption={account.encryption} />
        </Sheet>
      )}
      {open === 'account' && account && (
        <Sheet title={t.settings.groups.account} subtitle={account.email} onClose={close}>
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              <Rich text={t.settings.cloud(account.email)} />
            </p>
            <Button className="w-full" onClick={account.onSignOut}>
              {t.settings.signOut}
            </Button>
            <div className="mt-10 border-t border-slate-100 pt-4 dark:border-slate-800">
              <Button variant="danger" size="sm" className="w-full" onClick={() => setDeleting(true)}>
                <IconTrash className="h-4 w-4" /> {t.deletion.open}
              </Button>
            </div>
          </div>
        </Sheet>
      )}
      {open === 'demo' && (
        <Sheet title={t.settings.demo} onClose={close}>
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              <Rich text={demo > 0 ? t.settings.demoPresent : empty ? t.settings.demoOffer : t.settings.demoBlocked} />
            </p>
            {demo > 0 ? (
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
            ) : (
              empty && (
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
              )
            )}
          </div>
        </Sheet>
      )}

      {vacation && <BreakSheet existing={vacation === 'new' ? undefined : vacation} onClose={() => setVacation(null)} />}
      {deleting && account && <DeleteAccountSheet account={account.deleteAccount} data={data} onClose={() => setDeleting(false)} />}
      {editing && <SubjectSheet subject={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function Rows({ children }: { children: ReactNode }) {
  return <Card className="divide-y divide-slate-100 overflow-hidden p-0 dark:divide-slate-800">{children}</Card>
}

/** A line of the settings: what it is, how it stands now, and more behind a tap. */
function Row({ title, value, icon, alert, href, disabled, onClick }: { title: string; value?: string; icon?: ReactNode; alert?: boolean; href?: string; disabled?: boolean; onClick?: () => void }) {
  const cls = 'flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left transition active:bg-slate-50 disabled:opacity-60 dark:active:bg-slate-800'
  const content = (
    <>
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block font-semibold wrap-anywhere">{title}</span>
        {value && <span className={cx('line-clamp-2 text-xs wrap-anywhere', alert ? 'font-semibold text-amber-700 dark:text-amber-300' : 'text-muted')}>{value}</span>}
      </span>
      <IconChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
    </>
  )
  return href ? (
    <a href={href} className={cls}>
      {content}
    </a>
  ) : (
    <button type="button" className={cls} disabled={disabled} onClick={onClick}>
      {content}
    </button>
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
