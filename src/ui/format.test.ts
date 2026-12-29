import { describe, expect, it } from 'vitest'
import { amountText, amountValue } from './format'

/** Types the text one character at a time, as a person does. */
const typed = (text: string) => [...text].reduce((shown, key) => amountText(shown + key), '')

describe('amount field', () => {
  it.each([
    ['1500', '1500'],
    ['1,500', '1500'],
    ['1 500', '1500'],
    ['1,500,000', '1500000'],
    ['1,500.25', '1500.25'],
    ['1,50', '1.50'],
    ['250.5', '250.5'],
    // one key too many changes nothing
    ['1500.500', '1500.50'],
    ['500.000', '500.00'],
    ['1500,500', '1500.50'],
    ['12.3456', '12.34'],
  ])('reads %s as %s', (input, value) => {
    expect(amountValue(typed(input))).toBe(value)
    expect(amountValue(amountText(input.replace(/ /g, '')))).toBe(value)
  })
})
