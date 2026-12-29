import { describe, expect, it } from 'vitest'
import { normalizeAmount } from './format'

/** Types the text one character at a time, as a person does. */
const typed = (text: string) => [...text].reduce((value, key) => normalizeAmount(value + key), '')

describe('amount field', () => {
  it.each([
    ['1500', '1500'],
    ['1,500', '1500'],
    ['1.500', '1500'],
    ['1 500', '1500'],
    ['1,500,000', '1500000'],
    ['1,50', '1.50'],
    ['250.5', '250.5'],
    ['1,500.25', '1500.25'],
  ])('reads %s as %s', (input, value) => {
    expect(typed(input)).toBe(value)
    expect(normalizeAmount(input)).toBe(value)
  })
})
