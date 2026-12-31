import { addDays, combine, startOfWeek } from '../domain/dates'
import { scheduleLessonId } from '../domain/occurrences'
import type { AppData, Break, CollectionName, DateStr, Goal, Lesson, Note, Payment, Schedule, Student, Subject } from '../domain/types'
import { t } from '../i18n'
import { COLLECTIONS, type Store } from './store'

/**
 * Realistic sample data relative to `today`: 8 students, ~6 weeks of history and plans ahead.
 * A typical week: Mon 3, Tue 2, Wed 4, Thu 2, Fri 1, Sat 3 lessons.
 * Includes per-lesson payments, packages, debts, prepayments, a missed / cancelled / moved lesson,
 * an extra lesson, autumn holidays, a student away right now and the tutor's upcoming vacation.
 */
export function buildDemoData(today: DateStr): AppData {
  const text = t.sample
  const start = addDays(startOfWeek(today), -42) // Monday six weeks ago
  /** date in week `w` (0 = six weeks ago, 6 = current week), weekday 1..7 */
  const day = (w: number, weekday: number) => addDays(start, w * 7 + weekday - 1)

  const subjects: Subject[] = [
    { id: 'demo-sub-math', name: text.subjects.math, color: 'indigo', demo: true },
    { id: 'demo-sub-eng', name: text.subjects.english, color: 'sky', demo: true },
    { id: 'demo-sub-ukr', name: text.subjects.ukrainian, color: 'amber', demo: true },
    { id: 'demo-sub-prep', name: text.subjects.prep, color: 'emerald', demo: true },
  ]

  /** birthday `years` ago, shifted by `inDays` from today (so it comes up soon in reminders) */
  const bday = (years: number, inDays: number) => {
    const d = addDays(today, inDays)
    return `${Number(d.slice(0, 4)) - years}${d.slice(4)}`
  }
  const student = (id: string, name: string, price: number, extra: Partial<Student> = {}): Student => ({
    id,
    name,
    prices: [{ from: '2000-01-01', amount: price }],
    archived: false,
    demo: true,
    ...extra,
  })
  const students: Student[] = [
    student('demo-st-petro', text.students.petro, 500, {
      note: text.studentNotes.petro,
      birthday: bday(11, 61),
      contacts: [
        { id: 'c1', role: 'Мама', name: text.contacts.petroMum, phone: '+380 67 123 45 67', telegram: 'olena_ivanenko', birthday: bday(41, 1), note: text.contactNotes.petroMum },
        { id: 'c2', role: 'Тато', name: text.contacts.petroDad, phone: '+380 50 222 33 44' },
      ],
    }),
    student('demo-st-maria', text.students.maria, 450, {
      birthday: bday(12, 3),
      contacts: [{ id: 'c1', role: 'Мама', name: text.contacts.mariaMum, telegram: 'maria_mom' }],
    }),
    student('demo-st-oleh', text.students.oleh, 600, {
      note: text.studentNotes.oleh,
      birthday: bday(16, 120),
      phone: '+380 63 555 12 12',
      telegram: 'oleh_sh',
      contacts: [{ id: 'c1', role: 'Мама', name: text.contacts.olehMum, phone: '+380 63 555 00 01', email: 'n.shevchenko@example.com' }],
    }),
    student('demo-st-sofia', text.students.sofia, 400, {
      birthday: bday(10, 200),
      contacts: [{ id: 'c1', role: 'Бабуся', name: text.contacts.sofiaGran, phone: '+380 97 111 22 33', note: text.contactNotes.sofiaGran }],
    }),
    student('demo-st-anya', text.students.anya, 450, {
      birthday: bday(9, 40),
      contacts: [{ id: 'c1', role: 'Мама', name: text.contacts.anyaMum, phone: '+380 50 765 43 21', birthday: bday(35, 6) }],
    }),
    student('demo-st-denys', text.students.denys, 550, {
      note: text.studentNotes.denys,
      birthday: bday(13, 150),
      contacts: [{ id: 'c1', role: 'Тато', name: text.contacts.denysDad, telegram: 'tkachenko_dad' }],
    }),
    student('demo-st-maksym', text.students.maksym, 350, {
      note: text.studentNotes.maksym,
      birthday: bday(6, 90),
      contacts: [{ id: 'c1', role: 'Мама', name: text.contacts.maksymMum, phone: '+380 66 404 40 40', telegram: 'yulia_honchar' }],
    }),
    // finished studying three weeks ago — in the archive, history kept
    student('demo-st-ihor', text.students.ihor, 500, {
      note: text.studentNotes.ihor,
      archived: true,
      endedAt: day(3, 5),
      contacts: [{ id: 'c1', role: 'Мама', name: text.contacts.ihorMum, phone: '+380 68 777 88 99' }],
    }),
    // a brand-new student starting next week
    student('demo-st-veronika', text.students.veronika, 450, {
      birthday: bday(8, 300),
      contacts: [{ id: 'c1', role: 'Мама', name: text.contacts.veronikaMum, telegram: 'maryna_lys' }],
    }),
    student('demo-st-liza', text.students.liza, 500, {
      birthday: bday(14, 250),
      telegram: 'liza_r',
      contacts: [{ id: 'c1', role: 'Мама', name: text.contacts.lizaMum, phone: '+380 93 321 21 21' }],
    }),
  ]

  const sched = (id: string, studentId: string, weekday: number, time: string, duration: number, subjectId: string, from = start): Schedule => ({
    id,
    studentId,
    weekday,
    time,
    duration,
    from,
    subjectId,
    demo: true,
  })
  const schedules: Schedule[] = [
    // Monday: 3
    sched('demo-sc-petro-mon', 'demo-st-petro', 1, '16:00', 60, 'demo-sub-math'),
    sched('demo-sc-anya-mon', 'demo-st-anya', 1, '17:30', 60, 'demo-sub-ukr'),
    sched('demo-sc-denys-mon', 'demo-st-denys', 1, '19:00', 60, 'demo-sub-math'),
    // Tuesday: 2
    sched('demo-sc-sofia-tue', 'demo-st-sofia', 2, '16:00', 60, 'demo-sub-eng'),
    sched('demo-sc-oleh-tue', 'demo-st-oleh', 2, '17:30', 90, 'demo-sub-math'),
    // Wednesday: 4
    sched('demo-sc-maksym-wed', 'demo-st-maksym', 3, '15:00', 45, 'demo-sub-prep'),
    sched('demo-sc-anya-wed', 'demo-st-anya', 3, '16:00', 60, 'demo-sub-ukr'),
    sched('demo-sc-liza-wed', 'demo-st-liza', 3, '17:15', 60, 'demo-sub-eng', day(2, 1)),
    sched('demo-sc-sofia-wed', 'demo-st-sofia', 3, '18:30', 60, 'demo-sub-eng'),
    // Thursday: 2
    sched('demo-sc-petro-thu', 'demo-st-petro', 4, '16:00', 60, 'demo-sub-math'),
    sched('demo-sc-denys-thu', 'demo-st-denys', 4, '18:00', 60, 'demo-sub-math'),
    // Friday: 1
    sched('demo-sc-maria-fri', 'demo-st-maria', 5, '15:00', 45, 'demo-sub-eng'),
    sched('demo-sc-veronika-tue', 'demo-st-veronika', 2, '18:00', 60, 'demo-sub-eng', day(7, 1)),
    // Friday (finished)
    { ...sched('demo-sc-ihor-fri', 'demo-st-ihor', 5, '17:00', 60, 'demo-sub-math'), to: day(3, 5) },
    // Saturday: 3
    sched('demo-sc-maksym-sat', 'demo-st-maksym', 6, '10:00', 45, 'demo-sub-prep'),
    sched('demo-sc-oleh-sat', 'demo-st-oleh', 6, '11:00', 60, 'demo-sub-ukr'),
    sched('demo-sc-liza-sat', 'demo-st-liza', 6, '12:30', 60, 'demo-sub-eng', day(2, 1)),
  ]

  const override = (scheduleId: string, studentId: string, date: DateStr, time: string, duration: number, patch: Partial<Lesson>): Lesson => ({
    id: scheduleLessonId(scheduleId, date),
    studentId,
    scheduleId,
    plannedStart: combine(date, time),
    start: combine(date, time),
    duration,
    status: 'planned',
    demo: true,
    ...patch,
  })
  const lessons: Lesson[] = [
    override('demo-sc-petro-thu', 'demo-st-petro', day(6, 4), '16:00', 60, { status: 'done', note: text.lessonNotes.fractions }),
    override('demo-sc-sofia-tue', 'demo-st-sofia', day(6, 2), '16:00', 60, { status: 'done', note: text.lessonNotes.perfect }),
    override('demo-sc-petro-mon', 'demo-st-petro', day(5, 1), '16:00', 60, { status: 'missed', note: text.lessonNotes.noShow }),
    override('demo-sc-oleh-tue', 'demo-st-oleh', day(6, 2), '17:30', 90, { status: 'cancelled', note: text.lessonNotes.olympiad }),
    override('demo-sc-maria-fri', 'demo-st-maria', day(6, 5), '15:00', 45, { start: combine(day(6, 4), '14:00') }),
    override('demo-sc-anya-wed', 'demo-st-anya', day(6, 3), '16:00', 60, { start: combine(day(6, 3), '19:30'), note: text.lessonNotes.evening }),
    {
      id: 'demo-ls-sofia-extra',
      studentId: 'demo-st-sofia',
      start: combine(day(5, 6), '14:00'),
      duration: 60,
      status: 'done',
      subjectId: 'demo-sub-eng',
      note: text.lessonNotes.test,
      demo: true,
    },
  ]

  const brk = (id: string, studentId: string | undefined, from: DateStr, to: DateStr, reason: string): Break => ({ id, studentId, from, to, reason, demo: true })
  const breaks: Break[] = [
    // autumn school holidays — past
    brk('demo-br-petro-autumn', 'demo-st-petro', day(4, 1), day(4, 7), 'Канікули'),
    brk('demo-br-anya-autumn', 'demo-st-anya', day(4, 1), day(4, 7), 'Канікули'),
    brk('demo-br-maksym-autumn', 'demo-st-maksym', day(4, 1), day(4, 7), 'Канікули'),
    // Denys is away right now, back mid next week
    brk('demo-br-denys-trip', 'demo-st-denys', day(6, 1), day(7, 3), 'Від’їзд'),
    // Liza's family trip in three weeks
    brk('demo-br-liza-trip', 'demo-st-liza', day(9, 4), day(9, 7), 'Від’їзд'),
    // the tutor's own vacation
    brk('demo-br-me-vacation', undefined, day(12, 1), day(12, 7), 'Відпустка'),
  ]

  const pay = (id: string, studentId: string, date: DateStr, amount: number, extra: Partial<Payment> = {}): Payment => ({
    id,
    studentId,
    date,
    kind: 'money',
    amount,
    demo: true,
    ...extra,
  })
  const payments: Payment[] = [
    // Petro: pays now and then → owes for a few lessons
    pay('demo-pay-petro-1', 'demo-st-petro', day(0, 1), 2000, { note: text.payments.cash }),
    pay('demo-pay-petro-2', 'demo-st-petro', day(3, 4), 1500, { note: text.payments.card }),
    // Maria: package of 8
    pay('demo-pay-maria-pkg', 'demo-st-maria', addDays(start, -2), 3200, { kind: 'package', lessonsCount: 8 }),
    // Oleh: prepaid a lot
    pay('demo-pay-oleh-1', 'demo-st-oleh', day(0, 2), 6000, { note: text.payments.month }),
    pay('demo-pay-oleh-2', 'demo-st-oleh', day(5, 2), 4800),
    // Sofia: every other week, slightly behind
    pay('demo-pay-sofia-1', 'demo-st-sofia', day(0, 2), 1600),
    pay('demo-pay-sofia-2', 'demo-st-sofia', day(2, 2), 1600),
    pay('demo-pay-sofia-3', 'demo-st-sofia', day(4, 2), 1600),
    pay('demo-pay-sofia-4', 'demo-st-sofia', day(6, 3), 800),
    // Anya: always pays on time
    pay('demo-pay-anya-1', 'demo-st-anya', day(0, 1), 1800),
    pay('demo-pay-anya-2', 'demo-st-anya', day(2, 1), 1800),
    pay('demo-pay-anya-3', 'demo-st-anya', day(5, 1), 1800),
    // Denys: package of 10, topped up with money
    pay('demo-pay-denys-pkg', 'demo-st-denys', addDays(start, -1), 5000, { kind: 'package', lessonsCount: 10 }),
    pay('demo-pay-denys-1', 'demo-st-denys', day(5, 4), 1100, { note: text.payments.topUp }),
    // Maksym: monthly, ahead
    pay('demo-pay-maksym-1', 'demo-st-maksym', day(0, 3), 2800),
    pay('demo-pay-maksym-2', 'demo-st-maksym', day(5, 3), 2800),
    // Ihor: paid for everything before finishing
    pay('demo-pay-ihor-1', 'demo-st-ihor', day(0, 5), 2000),
    // Liza: started later, owes a bit
    pay('demo-pay-liza-1', 'demo-st-liza', day(2, 3), 2000),
    pay('demo-pay-liza-2', 'demo-st-liza', day(4, 3), 2000),
  ]

  const note = (id: string, studentId: string | undefined, date: DateStr, time: string, text: string): Note => ({
    id,
    studentId,
    date: combine(date, time),
    text,
    demo: true,
  })
  const notes: Note[] = [
    note('demo-nt-1', 'demo-st-petro', day(5, 4), '17:05', text.notes.fractions),
    note('demo-nt-2', 'demo-st-oleh', day(6, 2), '19:10', text.notes.exam),
    note('demo-nt-3', 'demo-st-liza', day(4, 3), '18:20', text.notes.potter),
    note('demo-nt-4', undefined, day(6, 1), '09:30', text.notes.shopping),
    note('demo-nt-5', 'demo-st-maksym', day(5, 6), '10:50', text.notes.reading),
  ]

  const goal = (id: string, studentId: string, title: string, extra: Partial<Goal> & { learnt?: [string, DateStr][]; open?: string[] }): Goal => {
    const { learnt = [], open = [], ...rest } = extra
    const topics = [...learnt.map(([title, doneAt]) => ({ title, doneAt })), ...open.map((title) => ({ title }))]
    return { id, studentId, title, state: 'now', order: 1, topics: topics.map((x, i) => ({ id: `${id}-t${i + 1}`, order: i + 1, ...x })), demo: true, ...rest }
  }
  const goals: Goal[] = [
    goal('demo-gl-petro-1', 'demo-st-petro', text.goals.catchUp, {
      subjectId: 'demo-sub-math',
      startedAt: day(1, 1),
      learnt: [[text.topics.fractions, day(3, 4)], [text.topics.percentages, day(5, 4)]],
      open: [text.topics.equations, text.topics.proportions, text.topics.areas],
    }),
    goal('demo-gl-petro-2', 'demo-st-petro', text.goals.nine, { subjectId: 'demo-sub-math', state: 'next', order: 2 }),
    goal('demo-gl-petro-3', 'demo-st-petro', text.goals.ten, { subjectId: 'demo-sub-math', state: 'next', order: 3 }),
    goal('demo-gl-petro-0', 'demo-st-petro', text.goals.tables, { subjectId: 'demo-sub-math', state: 'done', order: 0, startedAt: day(0, 1), doneAt: day(1, 1) }),
    goal('demo-gl-oleh-1', 'demo-st-oleh', text.goals.exam, { startedAt: day(0, 2), open: [text.topics.geometry, text.topics.essay] }),
  ]

  return { subjects, students, schedules, lessons, payments, breaks, notes, goals }
}

export function isEmpty(data: AppData) {
  return COLLECTIONS.every((c) => data[c].length === 0)
}

export function demoCount(data: AppData) {
  return COLLECTIONS.reduce((n, c) => n + (data[c] as { demo?: boolean }[]).filter((d) => d.demo).length, 0)
}

export async function addDemoData(store: Store, today: DateStr) {
  const demo = buildDemoData(today)
  for (const c of COLLECTIONS) for (const doc of demo[c]) await store.put(c, doc)
}

/** Only invented students so far: the user is trying the app out. */
export function isTrialMode(data: AppData) {
  return demoCount(data) > 0 && data.students.every((s) => s.demo)
}

/**
 * Keeps trial records marked: an edited demo record stays demo, and anything new created
 * in trial mode becomes demo too, so it is removed together with the rest.
 */
export function withTrialMark<T extends { id: string; demo?: boolean }>(data: AppData, name: CollectionName, doc: T): T {
  const existing = (data[name] as { id: string; demo?: boolean }[]).find((d) => d.id === doc.id)
  const demo = existing ? existing.demo : isTrialMode(data)
  return demo ? { ...doc, demo: true } : doc
}

function demoFilter(data: AppData) {
  const demoStudents = new Set(data.students.filter((s) => s.demo).map((s) => s.id))
  return (d: { demo?: boolean; studentId?: string }) => !!d.demo || (!!d.studentId && demoStudents.has(d.studentId))
}

/** The data as it will be once the demo records are gone. */
export function withoutDemo(data: AppData): AppData {
  const goes = demoFilter(data)
  const keep = <T extends { demo?: boolean; studentId?: string }>(records: T[]) => records.filter((d) => !goes(d))
  return {
    ...data,
    students: keep(data.students),
    schedules: keep(data.schedules),
    lessons: keep(data.lessons),
    payments: keep(data.payments),
    breaks: keep(data.breaks),
  }
}

/**
 * Removes demo records and anything the user added to demo students (lessons, payments, breaks).
 * A demo subject that a real student uses stays, as an ordinary one.
 */
export async function removeDemoData(store: Store, data: AppData) {
  const goes = demoFilter(data)
  const inUse = new Set([...data.schedules, ...data.lessons, ...data.goals].filter((d) => !goes(d)).map((d) => d.subjectId))
  for (const subject of data.subjects) {
    if (subject.demo && inUse.has(subject.id)) await store.put('subjects', { ...subject, demo: undefined })
  }
  for (const c of COLLECTIONS) {
    for (const doc of data[c] as { id: string; demo?: boolean; studentId?: string }[]) {
      if (goes(doc) && !(c === 'subjects' && inUse.has(doc.id))) await store.remove(c as CollectionName, doc.id)
    }
  }
}
