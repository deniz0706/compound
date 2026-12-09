import { describe, expect, it } from 'vitest'
import { addMoney, createMoney, formatMoney, getCurrencyFractionDigits, parseMoneyInput } from './money'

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

  it('parses Turkish and international decimal input exactly', () => {
    expect(parseMoneyInput('1.234,56', 'TRY').minorUnits).toBe(123456)
    expect(parseMoneyInput('1234,56', 'TRY').minorUnits).toBe(123456)
    expect(parseMoneyInput('1234.56', 'TRY').minorUnits).toBe(123456)
    expect(parseMoneyInput('1.234', 'TRY').minorUnits).toBe(123400)
  })

  it('respects zero- and three-decimal currencies', () => {
    expect(parseMoneyInput('1.234', 'JPY').minorUnits).toBe(1234)
    expect(parseMoneyInput('1.234', 'KWD').minorUnits).toBe(1234)
    expect(parseMoneyInput('1,234', 'KWD').minorUnits).toBe(1234)
  })

  it('rejects invalid or over-precise amounts', () => {
    expect(() => parseMoneyInput('12,345', 'TRY')).toThrow()
    expect(() => parseMoneyInput('abc', 'TRY')).toThrow()
    expect(() => parseMoneyInput('1,', 'TRY')).toThrow()
  })

  it('formats TRY using Turkish locale', () => {
    expect(formatMoney(createMoney(1250, 'TRY'))).toContain('12,50')
  })
})