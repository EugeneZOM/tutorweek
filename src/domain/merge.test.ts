import { describe, expect, it } from 'vitest'
import { AUTOMATIC, changedParts, editedSince, merge, stamp, type Version } from './merge'
import type { CollectionName, Lesson, Note, Student } from './types'

const student: Student = { id: 's1', name: 'Anna', phone: '1', prices: [{ from: '2026-01-01', amount: 500 }], contacts: [{ id: 'c1', role: 'Мама', phone: '5' }], archived: false }
const lesson: Lesson = { id: 'l1', studentId: 's1', start: '2026-12-01T10:00', duration: 60, status: 'planned' }

const edit = <T extends { id: string }>(c: CollectionName, before: Version, patch: Partial<T>, at: number): Version => {
  const doc = { ...before.doc, ...patch }
  return { doc, times: stamp(c, before, doc, at) }
}
const base: Version = { doc: student }
const change = (patch: Partial<Student>, at: number, from = base) => edit<Student>('students', from, patch, at)

describe('merge', () => {
  it('keeps changes to different parts from both sides', () => {
    const mine = change({ phone: '2', contacts: [...student.contacts!, { id: 'c2', role: 'Тато' }] }, 10)
    const theirs = change({ prices: [...student.prices, { from: '2026-12-01', amount: 700 }], contacts: [] }, 20)
    const { doc, lost } = merge('students', base, mine, theirs)
    expect(doc).toEqual({ ...student, phone: '2', prices: [...student.prices, { from: '2026-12-01', amount: 700 }], contacts: [{ id: 'c2', role: 'Тато' }] })
    expect(lost).toEqual([])
  })

  it('keeps the later edit of the same part, whichever side it is on', () => {
    const [early, late] = [change({ phone: 'early' }, 10), change({ phone: 'late' }, 20)]
    expect(merge('students', base, early, late)).toMatchObject({ doc: { phone: 'late' }, lost: ['phone'] })
    expect(merge('students', base, late, early)).toMatchObject({ doc: { phone: 'late' }, lost: [], times: { phone: 20 } })
  })

  it('takes the time of the part, not of the record', () => {
    const mine = change({ phone: 'mine' }, 10)
    const theirs = change({ note: 'later' }, 20, change({ phone: 'theirs' }, 5))
    expect(merge('students', base, mine, theirs).doc).toMatchObject({ phone: 'mine', note: 'later' })
  })

  it('leaves what an old version wrote, which has no times', () => {
    expect(merge('students', base, change({ phone: 'mine' }, 10), { doc: { ...student, phone: 'old app' } as Student })).toMatchObject({
      doc: { phone: 'old app' },
      lost: ['phone'],
    })
  })

  it('lets an automatic change give way without a word', () => {
    const mine = change({ phone: 'auto' }, AUTOMATIC)
    expect(merge('students', base, mine, change({ phone: 'theirs' }, 5))).toMatchObject({ doc: { phone: 'theirs' }, lost: [] })
    expect(merge('students', base, change({ phone: 'theirs' }, 5), mine)).toMatchObject({ doc: { phone: 'theirs' }, lost: [] })
  })

  it('keeps the parts of a lesson that belong together', () => {
    const from: Version = { doc: lesson }
    const mine = edit<Lesson>('lessons', from, { status: 'done', note: 'good' }, 10)
    const theirs = edit<Lesson>('lessons', from, { start: '2027-01-15T10:00', price: 900 }, 20)
    expect(merge('lessons', from, mine, theirs)).toMatchObject({ doc: { ...lesson, start: '2027-01-15T10:00', price: 900, note: 'good' }, lost: ['start'] })
  })

  it('brings together a lesson first saved on both sides', () => {
    const mine: Version = { doc: { ...lesson, status: 'missed' } as Lesson, times: { '*': 20 } }
    const theirs: Version = { doc: { ...lesson, status: 'cancelled', note: 'ill' } as Lesson, times: { '*': 10 } }
    expect(merge('lessons', undefined, mine, theirs).doc).toEqual({ ...lesson, status: 'missed', note: 'ill' })
  })

  it('takes back an edit that has already been sent', () => {
    const sent = change({ phone: '2' }, 10)
    const back = change({ phone: '1' }, 20, sent)
    expect(merge('students', base, back, sent).doc).toMatchObject({ phone: '1' })
  })

  it('removes a price or a field that one side removed', () => {
    const two = { doc: { ...student, prices: [...student.prices, { from: '2027-01-01', amount: 900 }] } as Student }
    const mine = change({ prices: student.prices, phone: undefined }, 10, two)
    const { doc } = merge('students', two, mine, change({ note: 'x' }, 20, two))
    expect(doc).toEqual({ ...student, phone: undefined, note: 'x' })
  })

  it('does not double the contact of an early version', () => {
    const old = { doc: { ...student, contacts: undefined, contact: '@mum' } as Student }
    const moved = (id: string, at: number) => change({ contact: undefined, contacts: [{ id, role: 'Батьки', telegram: 'mum' }] }, at, old)
    expect((merge('students', old, moved('a', 10), moved('b', 20)).doc as Student).contacts).toEqual([{ id: 'b', role: 'Батьки', telegram: 'mum' }])
    expect(merge('students', old, moved('a', 10), change({ phone: '9' }, 20, old)).doc).toEqual({ ...student, phone: '9', contacts: [{ id: 'a', role: 'Батьки', telegram: 'mum' }] })
  })

  it('takes a payment or a note as a whole', () => {
    const note = { doc: { id: 'n', date: '2026-01-01T10:00', text: 'a' } }
    const mine = edit<Note>('notes', note, { text: 'b' }, 10)
    expect(merge('notes', note, mine, note).doc).toEqual({ ...note.doc, text: 'b' })
  })
})

it('sees no change in another order of fields or in an empty field', () => {
  expect(changedParts('lessons', lesson, { note: '', ...Object.fromEntries(Object.entries(lesson).reverse()) } as unknown as Lesson)).toEqual([])
})

it('tells edits made after a removal', () => {
  expect(editedSince('students', base, base, 10)).toBe(false)
  expect(editedSince('students', base, change({ phone: '2' }, 5), 10)).toBe(false)
  expect(editedSince('students', base, change({ phone: '2' }, 15), 10)).toBe(true)
  expect(editedSince('students', base, { doc: { ...student, phone: '2' } as Student }, 10)).toBe(true)
})
