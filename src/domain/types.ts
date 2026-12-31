/** Local date, `YYYY-MM-DD`. */
export type DateStr = string
/** Local date-time, `YYYY-MM-DDTHH:mm`. */
export type DateTimeStr = string

/** Marks records created by "Додати тестові дані" so they can be removed in one go. */
interface DemoFlag {
  demo?: boolean
}

export type SubjectColor = 'indigo' | 'sky' | 'emerald' | 'amber' | 'rose' | 'fuchsia' | 'teal' | 'orange'

export interface Subject extends DemoFlag {
  id: string
  name: string
  color: SubjectColor
}

export interface PricePoint {
  from: DateStr
  amount: number
}

/** A person related to the student: mum, dad, grandma… */
export interface Contact {
  id: string
  /** "Мама", "Тато", "Бабуся"… */
  role: string
  /** full name */
  name?: string
  phone?: string
  /** Telegram username without @ */
  telegram?: string
  email?: string
  birthday?: DateStr
  note?: string
}

export interface Student extends DemoFlag {
  id: string
  name: string
  /** @deprecated single free-text contact from early versions; shown until contacts are edited */
  contact?: string
  note?: string
  prices: PricePoint[]
  /** hidden from the students list (history, payments and debts are kept) */
  archived: boolean
  /** last day of studies: no scheduled lessons after it */
  endedAt?: DateStr
  birthday?: DateStr
  /** the student's own phone / Telegram */
  phone?: string
  telegram?: string
  contacts?: Contact[]
}

/** Free-form note: about a student or general (no studentId). */
export interface Note extends DemoFlag {
  id: string
  studentId?: string
  /** when it was written */
  date: DateTimeStr
  text: string
}

/** What the student is to learn on the way to a goal. */
export interface Topic {
  id: string
  title: string
  note?: string
  /** place in the goal's list */
  order: number
  /** when it was learnt */
  doneAt?: DateStr
}

/** Being worked on, planned for later, or reached. */
export type GoalState = 'now' | 'next' | 'done'

/** What a student comes to the lessons for: "catch up with school", "get a 9". */
export interface Goal extends DemoFlag {
  id: string
  studentId: string
  title: string
  subjectId?: string
  state: GoalState
  /** place among the student's goals */
  order: number
  startedAt?: DateStr
  doneAt?: DateStr
  topics: Topic[]
}

export interface Schedule extends DemoFlag {
  id: string
  studentId: string
  /** 1 = Monday … 7 = Sunday */
  weekday: number
  /** `HH:mm` */
  time: string
  /** minutes */
  duration: number
  from: DateStr
  to?: DateStr
  subjectId?: string
  /** the tutor removed this day: it is not offered again when the student comes back */
  removed?: boolean
}

export type LessonStatus = 'planned' | 'done' | 'cancelled' | 'missed'
/** Status as shown/billed: adds 'paused' for scheduled lessons that fall into a break. */
export type EffectiveStatus = LessonStatus | 'paused'

/**
 * A period without lessons: a student's holidays / trip / illness,
 * or the tutor's own vacation when `studentId` is not set.
 * Scheduled lessons inside it are paused unless explicitly saved as a lesson.
 */
export interface Break extends DemoFlag {
  id: string
  studentId?: string
  from: DateStr
  /** inclusive */
  to: DateStr
  reason?: string
}

export interface Lesson extends DemoFlag {
  /** For lessons from a schedule: `${scheduleId}_${plannedDate}` */
  id: string
  studentId: string
  scheduleId?: string
  plannedStart?: DateTimeStr
  start: DateTimeStr
  duration: number
  status: LessonStatus
  price?: number
  note?: string
  /** Overrides the schedule's subject (or sets it for one-off lessons). */
  subjectId?: string
  /** status 'missed' only: the student didn't warn — the lesson is paid as if given */
  chargeMissed?: boolean
  /** status 'cancelled' by a pause: the pause's id, so that removing it brings the lesson back */
  pausedBy?: string
}

export type PaymentKind = 'money' | 'package' | 'refund'

export interface Payment extends DemoFlag {
  id: string
  studentId: string
  date: DateStr
  kind: PaymentKind
  amount: number
  lessonsCount?: number
  packageId?: string
  note?: string
}

export interface AppData {
  subjects: Subject[]
  students: Student[]
  schedules: Schedule[]
  lessons: Lesson[]
  payments: Payment[]
  breaks: Break[]
  notes: Note[]
  goals: Goal[]
}

export type CollectionName = keyof AppData
