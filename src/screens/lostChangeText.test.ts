import { expect, it } from 'vitest'
import { emptyData } from '../data/store'
import type { Goal, Lesson, Payment, Schedule, Student } from '../domain/types'
import { lostChangeText as made } from './lostChangeText'

// what is not to be broken over two lines is tested in tidy.test.ts
const lostChangeText = (...args: Parameters<typeof made>) => made(...args).replaceAll('\u00a0', ' ')

const anna: Student = { id: 's1', name: 'Анна', prices: [], archived: false }
const data = { ...emptyData(), students: [anna] }

it('names the record and what was not applied', () => {
  const lesson: Lesson = { id: 'l', studentId: 's1', start: '2020-12-01T10:00', duration: 60, status: 'done' }
  const slot: Schedule = { id: 'd', studentId: 's1', weekday: 1, time: '10:00', duration: 60, from: '2020-01-01' }
  const payment: Payment = { id: 'p', studentId: 'gone', date: '2020-12-01', kind: 'money', amount: 500 }
  const text = [
    lostChangeText({ collection: 'students', doc: anna, reason: 'changed', parts: ['prices/2020-01-01', 'prices/2020-02-01', 'phone'] }, data),
    lostChangeText({ collection: 'lessons', doc: lesson, reason: 'changed', parts: ['start'] }, data),
    lostChangeText({ collection: 'schedules', doc: slot, reason: 'kept', parts: [] }, data),
    lostChangeText({ collection: 'payments', doc: payment, reason: 'deleted', parts: [] }, data),
  ]
  expect(text[0]).toBe('Анна: лишилася пізніша зміна з іншого пристрою (ціна, телефон).')
  expect(text[1]).toMatch(/^Анна, заняття, .*1 грудня 2020, 10:00: лишилася .*\(час, статус або ціна\)/)
  expect(text[2]).toMatch(/^Анна, розклад, щопонеділка/)
  expect(text[3]).toMatch(/^оплата, 500.*видалено на іншому пристрої/)
})

it('names the topics that went with a goal deleted elsewhere', () => {
  const goal: Goal = {
    id: 'g', studentId: 's1', title: 'Отримати 9', state: 'now', order: 1,
    topics: [{ id: 'a', title: 'Дроби', order: 1 }, { id: 'b', title: 'Відсотки', order: 2, doneAt: '2020-12-01' }, { id: 'c', title: 'Площі', order: 3 }],
  }
  expect(lostChangeText({ collection: 'goals', doc: goal, reason: 'deleted', parts: [] }, data)).toMatch(/Отримати 9.*видалено на іншому пристрої.*: Дроби, Площі\./)
  const bare: Goal = { ...goal, topics: [] }
  expect(lostChangeText({ collection: 'goals', doc: bare, reason: 'deleted', parts: [] }, data)).toMatch(/не збережено\.$/)
})
