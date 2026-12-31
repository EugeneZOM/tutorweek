import { tidy } from '../i18n/tidy'
import { telegramName, telegramUrl, telUrl } from './contactUtils'
import { useState, type ReactNode } from 'react'
import { useData } from '../data/useData'
import { newId } from '../data/store'
import { formatDayShort, today } from '../domain/dates'
import { migrateContacts, ageOn, contactsOf, yearsWord } from '../domain/people'
import type { Contact, Student } from '../domain/types'
import { roleLabel, t } from '../i18n'
import { confirmAction, cx, toast } from '../ui/format'
import { IconChevronRight, IconPhone, IconPlus, IconSend, IconTrash } from '../ui/icons'
import { Button, Card, Empty, Field, Input, Section, Sheet, SheetAction } from '../ui/kit'
import { RowList } from '../ui/RowList'

const ROLES = ['Мама', 'Тато', 'Бабуся', 'Дідусь']

const viberUrl = (p: string) => `viber://chat?number=${encodeURIComponent(p.replace(/[^+\d]/g, ''))}`

function ActionButton({ href, label, children, tone }: { href: string; label: string; children: ReactNode; tone: string }) {
  return (
    <a
      href={href}
      target={href.startsWith('http') ? '_blank' : undefined}
      rel="noreferrer"
      onClick={(e) => e.stopPropagation()}
      className={cx('flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-semibold transition active:scale-90', tone)}
      aria-label={label}
    >
      {children}
    </a>
  )
}

/** Call / Viber / Telegram / email buttons for a person. */
export function ContactActions({ phone, telegram, email }: { phone?: string; telegram?: string; email?: string }) {
  if (!phone && !telegram && !email) return null
  return (
    <div className="flex flex-wrap gap-2">
      {phone && (
        <ActionButton href={telUrl(phone)} label={t.contacts.call} tone="bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
          <IconPhone className="h-4 w-4" /> {t.contacts.callShort}
        </ActionButton>
      )}
      {phone && (
        <ActionButton href={viberUrl(phone)} label="Viber" tone="bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
          Viber
        </ActionButton>
      )}
      {telegram && (
        <ActionButton href={telegramUrl(telegram)} label="Telegram" tone="bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
          <IconSend className="h-4 w-4" /> Telegram
        </ActionButton>
      )}
      {email && (
        <ActionButton href={`mailto:${email}`} label="Email" tone="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
          ✉️ Email
        </ActionButton>
      )}
    </div>
  )
}

function birthdayLine(birthday: string | undefined) {
  if (!birthday) return null
  return tidy(`🎂 ${formatDayShort(birthday)} ${birthday.slice(0, 4)} · ${yearsWord(ageOn(birthday, today()))}`)
}

/** Student's own info: birthday, phone, Telegram, note. */
export function AboutStudent({ student, onEdit }: { student: Student; onEdit: () => void }) {
  const has = student.birthday || student.phone || student.telegram || student.note
  return (
    <Section title={t.contacts.about} action={<Button variant="ghost" size="sm" onClick={onEdit}>{t.common.change}</Button>}>
      {has ? (
        <Card className="space-y-3">
          {student.birthday && <div className="text-[15px]">{birthdayLine(student.birthday)}</div>}
          {(student.phone || student.telegram) && (
            <div className="space-y-1.5">
              <div className="text-xs text-muted">
                {[student.phone, student.telegram && `@${student.telegram}`].filter(Boolean).join('\u00a0· ')}
              </div>
              <ContactActions phone={student.phone} telegram={student.telegram} />
            </div>
          )}
          {student.note && <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{tidy(student.note)}</p>}
        </Card>
      ) : (
        <Empty>{t.contacts.aboutEmpty}</Empty>
      )}
    </Section>
  )
}

export function ContactsSection({ student }: { student: Student }) {
  const [editing, setEditing] = useState<Contact | 'new' | null>(null)
  const contacts = contactsOf(student)
  return (
    <Section
      title={t.contacts.title}
      action={
        <Button variant="ghost" size="sm" onClick={() => setEditing('new')}>
          <IconPlus className="h-4 w-4" /> {t.common.add}
        </Button>
      }
    >
      {contacts.length === 0 ? (
        <Empty>{t.contacts.empty}</Empty>
      ) : (
        <RowList items={contacts} className="space-y-2.5">
          {(c) => (
            <Card className="space-y-2.5">
              {/* a button of its own: links must not sit inside one */}
              <button className="-m-4 flex w-[calc(100%+2rem)] items-start justify-between gap-2 p-4 text-left" onClick={() => setEditing(c)}>
                <span className="block min-w-0">
                  <span className="inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">{roleLabel(c.role)}</span>
                  {c.name && <span className="mt-1 block truncate font-semibold">{c.name}</span>}
                  <span className="block text-xs text-muted">
                    {[c.phone, c.telegram && `@${c.telegram}`, c.email].filter(Boolean).join('\u00a0· ')}
                  </span>
                  {c.birthday && <span className="mt-0.5 block text-xs text-muted">{birthdayLine(c.birthday)}</span>}
                  {c.note && <span className="mt-0.5 block text-xs text-muted">{tidy(c.note)}</span>}
                </span>
                <IconChevronRight className="mt-1 h-4 w-4 shrink-0 text-slate-300" />
              </button>
              <ContactActions phone={c.phone} telegram={c.telegram} email={c.email} />
            </Card>
          )}
        </RowList>
      )}
      {editing && <ContactSheet student={student} contact={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </Section>
  )
}

function ContactSheet({ student, contact, onClose }: { student: Student; contact?: Contact; onClose: () => void }) {
  const { store } = useData()
  // the new-student form saves a parent as 'Батьки': offer it only to such a contact
  const roles = contact?.role === 'Батьки' ? [...ROLES, 'Батьки'] : ROLES
  const [role, setRole] = useState(contact?.role ?? ROLES[0])
  const [customRole, setCustomRole] = useState(contact && !roles.includes(contact.role) ? contact.role : '')
  const [name, setName] = useState(contact?.name ?? '')
  const [phone, setPhone] = useState(contact?.phone ?? '')
  const [telegram, setTelegram] = useState(contact?.telegram ? `@${contact.telegram}` : '')
  const [email, setEmail] = useState(contact?.email ?? '')
  const [birthday, setBirthday] = useState(contact?.birthday ?? '')
  const [note, setNote] = useState(contact?.note ?? '')
  const isCustom = !roles.includes(role)
  const finalRole = (isCustom ? customRole : role).trim()

  const saveList = (list: Contact[]) => void store.put('students', { ...migrateContacts(student), contacts: list })

  return (
    <Sheet title={contact ? t.contacts.contact : t.contacts.newTitle} subtitle={student.name} onClose={onClose}>
      {(close) => (
        <div className="space-y-5">
          <Field label={t.contacts.who}>
            <div className="flex flex-wrap gap-2">
              {[...roles, 'Інше'].map((r) => {
                const on = r === 'Інше' ? isCustom : role === r
                return (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setRole(r === 'Інше' ? customRole || 'Інше' : r)}
                    className={cx(
                      'min-h-10 rounded-full px-4 text-sm font-semibold transition-all active:scale-95',
                      on ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30' : 'bg-slate-100 dark:bg-slate-800',
                    )}
                  >
                    {r === 'Інше' ? t.contacts.other : roleLabel(r)}
                  </button>
                )
              })}
            </div>
          </Field>
          {isCustom && (
            <Field label={t.contacts.relation}>
              <Input value={customRole} onChange={(e) => setCustomRole(e.target.value)} placeholder={t.contacts.relationPlaceholder} />
            </Field>
          )}
          <Field label={t.contacts.fullName}>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t.contacts.fullNamePlaceholder} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t.contacts.phone}>
              <Input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t.common.phonePlaceholder} />
            </Field>
            <Field label="Telegram">
              <Input value={telegram} onChange={(e) => setTelegram(e.target.value)} placeholder={t.common.telegramPlaceholder} />
            </Field>
          </div>
          <Field label="Email">
            <Input type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t.common.optional} />
          </Field>
          <Field label={t.contacts.birthday} hint={t.contacts.remindHint}>
            <Input type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} />
          </Field>
          <Field label={t.common.note}>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t.contacts.notePlaceholder} />
          </Field>
          <SheetAction>
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={!finalRole || finalRole === 'Інше'}
              onClick={() => {
                const c: Contact = {
                  id: contact && contact.id !== 'legacy' ? contact.id : newId(),
                  role: finalRole,
                  name: name.trim() || undefined,
                  phone: phone.trim() || undefined,
                  telegram: telegramName(telegram) || undefined,
                  email: email.trim() || undefined,
                  birthday: birthday || undefined,
                  note: note.trim() || undefined,
                }
                const list = contactsOf(student).filter((x) => x.id !== contact?.id)
                const idx = contactsOf(student).findIndex((x) => x.id === contact?.id)
                list.splice(idx >= 0 ? idx : list.length, 0, c)
                saveList(list)
                toast(contact ? t.contacts.saved : t.contacts.added)
                close()
              }}
            >
              {t.common.save}
            </Button>
          </SheetAction>
          {contact && (
            <Button
              variant="danger"
              size="sm"
              className="w-full"
              onClick={async () => {
                const ok = await confirmAction({ title: t.contacts.deleteTitle, message: `${roleLabel(contact.role)}${contact.name ? `: ${contact.name}` : ''}`, confirmLabel: t.common.delete, danger: true })
                if (!ok) return
                saveList(contactsOf(student).filter((x) => x.id !== contact.id))
                toast(t.contacts.deleted)
                close()
              }}
            >
              <IconTrash className="h-4 w-4" /> {t.contacts.delete}
            </Button>
          )}
        </div>
      )}
    </Sheet>
  )
}
