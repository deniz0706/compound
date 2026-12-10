import { describe, expect, it } from 'vitest'
import { localDateString, localDateTimeString, localMonthKey } from './date'

describe('Istanbul calendar helpers', () => {
  it('keeps the Istanbul day while UTC is still on the previous date', () => {
    const instant = new Date('2026-12-09T22:30:00.000Z')
    expect(localDateString(instant)).toBe('2026-12-10')
    expect(localMonthKey(instant)).toBe('2026-12')
    expect(instant.toISOString().slice(0, 10)).toBe('2026-12-09')
  })

  it('keeps the Istanbul month at the UTC month boundary', () => {
    const instant = new Date('2026-12-31T22:30:00.000Z')
    expect(localDateString(instant)).toBe('2027-01-01')
    expect(localMonthKey(instant)).toBe('2027-01')
  })

  it('formats a date-time input in Istanbul local time', () => {
    expect(localDateTimeString(new Date('2026-12-09T22:30:00.000Z'))).toBe('2026-12-10T01:30')
  })

  it('supports an explicit timezone and rejects invalid dates', () => {
    expect(localDateString(new Date('2026-12-10T00:30:00.000Z'), 'UTC')).toBe('2026-12-10')
    expect(() => localDateString(new Date(Number.NaN))).toThrow()
  })
})
