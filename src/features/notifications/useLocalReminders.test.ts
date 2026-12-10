import { describe, expect, it } from 'vitest'
import { getReminderScheduleDate } from './useLocalReminders'

describe('getReminderScheduleDate', () => {
  it('schedules on the due date at the configured local time', () => {
    const result = getReminderScheduleDate('2026-12-10', 0, '08:35')
    expect(result.getFullYear()).toBe(2026)
    expect(result.getMonth()).toBe(11)
    expect(result.getDate()).toBe(10)
    expect(result.getHours()).toBe(8)
    expect(result.getMinutes()).toBe(35)
  })

  it('moves the reminder by calendar days, including month boundaries', () => {
    const result = getReminderScheduleDate('2027-01-02', 3, '21:10')
    expect(result.getFullYear()).toBe(2026)
    expect(result.getMonth()).toBe(11)
    expect(result.getDate()).toBe(30)
    expect(result.getHours()).toBe(21)
    expect(result.getMinutes()).toBe(10)
  })

  it('rejects impossible dates and invalid times', () => {
    expect(() => getReminderScheduleDate('2026-02-30', 1, '09:00')).toThrow()
    expect(() => getReminderScheduleDate('2026-12-10', 1, '24:00')).toThrow()
  })
})
