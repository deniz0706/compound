import { describe, expect, it } from 'vitest'
import { addMoney, createMoney, formatMoney, getCurrencyFractionDigits } from './money'

describe('money', () => {
  it('stores TRY 12.50 as 1250 kuruş', () => {
    expect(createMoney(1250, 'TRY')).toEqual({ minorUnits: 1250, currency: 'TRY' })
  })

  it('adds integer minor units without floating-point drift', () => {
    expect(addMoney(createMoney(10, 'TRY'), createMoney(20, 'TRY')).minorUnits).toBe(30)
  })

  it('rejects mixed currencies', () => {
    expect(() => addMoney(createMoney(100, 'TRY'), createMoney(100, 'USD'))).toThrow()
  })

  it('rejects non-integer amounts', () => {
    expect(() => createMoney(12.5, 'TRY')).toThrow()
  })

  it('uses ISO currency precision metadata', () => {
    expect(getCurrencyFractionDigits('TRY')).toBe(2)
    expect(getCurrencyFractionDigits('JPY')).toBe(0)
    expect(getCurrencyFractionDigits('KWD')).toBe(3)
  })

  it('formats TRY using Turkish locale', () => {
    expect(formatMoney(createMoney(1250, 'TRY'))).toContain('12,50')
  })
})