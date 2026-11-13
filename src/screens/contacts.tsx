import { useState, type ReactNode } from 'react'
import { useData } from '../data/DataContext'
import { newId } from '../data/store'
import { formatDayShort, today } from '../domain/dates'
import { ageOn, contactsOf, migrateContacts, yearsWord } from '../domain/people'
import type { Contact, Student } from '../domain/types'
import { confirmAction, cx, toast } from '../ui/format'
import { IconPhone, IconPlus, IconSend, IconTrash } from '../ui/icons'
import { Button, Card, Empty, Field, Input, Section, Sheet } from '../ui/kit'

const ROLES = ['Мама', 'Тато', 'Бабуся', 'Дідусь']

export const telegramUrl = (u: string) => `https://t.me/${u.replace(/^@/, '')}`
export const telUrl = (p: string) => `tel:${p.replace(/[^+\d]/g, '')}`
export const viberUrl = (p: string) => `viber://chat?number=${encodeURIComponent(p.replace(/[^+\d]/g, ''))}`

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
        <ActionButton href={telUrl(phone)} label="Подзвонити" tone="bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
          <IconPhone className="h-4 w-4" /> Дзвінок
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

export function birthdayLine(birthday: string | undefined) {
  if (!birthday) return null
  const t = today()
  return `🎂 ${formatDayShort(birthday)} ${birthday.slice(0, 4)} · ${yearsWord(ageOn(birthday, t))}`
}

/** Student's own info: birthday, phone, Telegram, note. */
export function AboutStudent({ student, onEdit }: { student: Student; onEdit: () => void }) {
  const has = student.birthday || student.phone || student.telegram || student.note
  return (
    <Section title="Про учня" action={<Button variant="ghost" size="sm" onClick={onEdit}>Змінити</Button>}>
      {has ? (
        <Card className="space-y-3">
          {student.birthday && <div className="text-[15px]">{birthdayLine(student.birthday)}</div>}
          {(student.phone || student.telegram) && (
            <div className="space-y-1.5">
              <div className="text-xs text-slate-500">
                {[student.phone, student.telegram && `@${student.telegram}`].filter(Boolean).join(' · ')}
              </div>
              <ContactActions phone={student.phone} telegram={student.telegram} />
            </div>
          )}
          {student.note && <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{student.note}</p>}
        </Card>
      ) : (
        <Empty>Дата народження, телефон чи Telegram учня — натисніть «Змінити».</Empty>
      )}
    </Section>
  )
}

export function ContactsSection({ student }: { student: Student }) {
  const [editing, setEditing] = useState<Contact | 'new' | null>(null)
  const contacts = contactsOf(student)
  return (
    <Section
      title="Батьки та контакти"
      action={
        <Button variant="ghost" size="sm" onClick={() => setEditing('new')}>
          <IconPlus className="h-4 w-4" /> Додати
        </Button>
      }
    >
      {contacts.length === 0 ? (
        <Empty>Додайте маму, тата чи інших рідних — з телефоном, Telegram і днем народження.</Empty>
      ) : (
        <div className="space-y-2.5">
          {contacts.map((c) => (
            <Card key={c.id} onClick={() => setEditing(c)} className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">{c.role}</span>
                  {c.name && <div className="mt-1 truncate font-semibold">{c.name}</div>}
                  <div className="text-xs text-slate-500">
                    {[c.phone, c.telegram && `@${c.telegram}`, c.email].filter(Boolean).join(' · ')}
                  </div>
                  {c.birthday && <div className="mt-0.5 text-xs text-slate-500">{birthdayLine(c.birthday)}</div>}
                  {c.note && <div className="mt-0.5 text-xs text-slate-500">{c.note}</div>}
                </div>
              </div>
              <ContactActions phone={c.phone} telegram={c.telegram} email={c.email} />
            </Card>
          ))}
        </div>
      )}
      {editing && <ContactSheet student={student} contact={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </Section>
  )
}

function ContactSheet({ student, contact, onClose }: { student: Student; contact?: Contact; onClose: () => void }) {
  const { store } = useData()
  const [role, setRole] = useState(contact?.role ?? ROLES[0])
  const [customRole, setCustomRole] = useState(contact && !ROLES.includes(contact.role) ? contact.role : '')
  const [name, setName] = useState(contact?.name ?? '')
  const [phone, setPhone] = useState(contact?.phone ?? '')
  const [telegram, setTelegram] = useState(contact?.telegram ? `@${contact.telegram}` : '')
  const [email, setEmail] = useState(contact?.email ?? '')
  const [birthday, setBirthday] = useState(contact?.birthday ?? '')
  const [note, setNote] = useState(contact?.note ?? '')
  const isCustom = !ROLES.includes(role)
  const finalRole = (isCustom ? customRole : role).trim()

  const saveList = (list: Contact[]) => void store.put('students', { ...migrateContacts(student), contacts: list })

  return (
    <Sheet title={contact ? 'Контакт' : 'Новий контакт'} subtitle={student.name} onClose={onClose}>
      {(close) => (
        <div className="space-y-5">
          <Field label="Хто це">
            <div className="flex flex-wrap gap-2">
              {[...ROLES, 'Інше'].map((r) => {
                const on = r === 'Інше' ? isCustom : role === r
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRole(r === 'Інше' ? customRole || 'Інше' : r)}
                    className={cx(
                      'min-h-10 rounded-full px-4 text-sm font-semibold transition-all active:scale-95',
                      on ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30' : 'bg-slate-100 dark:bg-slate-800',
                    )}
                  >
                    {r}
                  </button>
                )
              })}
            </div>
          </Field>
          {isCustom && (
            <Field label="Ким доводиться">
              <Input value={customRole} onChange={(e) => setCustomRole(e.target.value)} placeholder="Напр.: Тітка, Няня" />
            </Field>
          )}
          <Field label="Прізвище, ім’я, по батькові">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Напр.: Іваненко Олена Петрівна" />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Телефон">
              <Input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+380…" />
            </Field>
            <Field label="Telegram">
              <Input value={telegram} onChange={(e) => setTelegram(e.target.value)} placeholder="@нікнейм" />
            </Field>
          </div>
          <Field label="Email">
            <Input type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Необов’язково" />
          </Field>
          <Field label="День народження" hint="Нагадаємо заздалегідь у розкладі.">
            <Input type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} />
          </Field>
          <Field label="Нотатка">
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Напр.: краще писати після 18:00" />
          </Field>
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
                telegram: telegram.trim().replace(/^@/, '') || undefined,
                email: email.trim() || undefined,
                birthday: birthday || undefined,
                note: note.trim() || undefined,
              }
              const list = contactsOf(student).filter((x) => x.id !== contact?.id)
              const idx = contactsOf(student).findIndex((x) => x.id === contact?.id)
              list.splice(idx >= 0 ? idx : list.length, 0, c)
              saveList(list)
              toast(contact ? 'Контакт збережено' : 'Контакт додано')
              close()
            }}
          >
            Зберегти
          </Button>
          {contact && (
            <Button
              variant="danger"
              size="sm"
              className="w-full"
              onClick={async () => {
                const ok = await confirmAction({ title: 'Видалити контакт?', message: `${contact.role}${contact.name ? `: ${contact.name}` : ''}`, confirmLabel: 'Видалити', danger: true })
                if (!ok) return
                saveList(contactsOf(student).filter((x) => x.id !== contact.id))
                toast('Контакт видалено')
                close()
              }}
            >
              <IconTrash className="h-4 w-4" /> Видалити контакт
            </Button>
          )}
        </div>
      )}
    </Sheet>
  )
}
