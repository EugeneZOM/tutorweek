import { expect, it } from 'vitest'
import { emptyData } from '../data/store'
import type { Lesson, Payment, Schedule, Student } from '../domain/types'
import { lostChangeText } from './lostChangeText'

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
