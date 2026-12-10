import { describe, expect, it } from 'vitest'
import { calculateSavingsRate } from './analytics'

describe('calculateSavingsRate', () => {
  it('calculates retained income after expenses', () => {
    expect(calculateSavingsRate({ minorUnits: 10000, currency: 'TRY' }, [
      { minorUnits: 6500, currency: 'TRY' }
    ])).toBe(35)
  })

  it('allows a negative savings rate when expenses exceed income', () => {
    expect(calculateSavingsRate({ minorUnits: 10000, currency: 'TRY' }, [
      { minorUnits: 12000, currency: 'TRY' }
    ])).toBe(-20)
  })

  it('returns null when no income was recorded', () => {
    expect(calculateSavingsRate({ minorUnits: 0, currency: 'TRY' }, [])).toBeNull()
  })

  it('rejects mixed currencies and unsafe totals', () => {
    expect(() => calculateSavingsRate({ minorUnits: 100, currency: 'TRY' }, [
      { minorUnits: 10, currency: 'USD' }
    ])).toThrow(TypeError)
    expect(() => calculateSavingsRate({ minorUnits: 100, currency: 'TRY' }, [
      { minorUnits: Number.MAX_SAFE_INTEGER, currency: 'TRY' },
      { minorUnits: 1, currency: 'TRY' }
    ])).toThrow(RangeError)
  })
})
