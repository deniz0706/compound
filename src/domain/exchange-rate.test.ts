import { describe, expect, it } from 'vitest'
import { convertMoney, parseExchangeRateInput, validateExchangeRate, type ExchangeRate } from './exchange-rate'

const rate = (overrides: Partial<ExchangeRate> = {}): ExchangeRate => ({
  id: 'rate-1', created_at: '2026-12-10T10:00:00.000Z', updated_at: '2026-12-10T10:00:00.000Z',
  deleted_at: null, owner_id: null, baseCurrency: 'USD', quoteCurrency: 'TRY',
  rateScaled: 3_200_000_000, effectiveAt: '2026-12-10T09:00:00.000Z', source: 'manual', sourceLabel: 'Manuel',
  ...overrides
})

describe('exchange rates', () => {
  it('parses a decimal rate into fixed precision without floating point', () => {
    expect(parseExchangeRateInput('32,125')).toBe(3_212_500_000)
    expect(parseExchangeRateInput('0.00000001')).toBe(1)
  })
  it('converts using source and target currency precision', () => {
    expect(convertMoney({ minorUnits: 100, currency: 'USD' }, rate())).toEqual({ minorUnits: 3200, currency: 'TRY' })
    expect(convertMoney({ minorUnits: 3200, currency: 'TRY' }, rate())).toEqual({ minorUnits: 100, currency: 'USD' })
    expect(convertMoney({ minorUnits: 1000, currency: 'JPY' }, rate({ baseCurrency: 'JPY', rateScaled: 22_000_000 })).minorUnits).toBe(22000)
  })
  it('rounds half away from zero to the target minor unit', () => {
    expect(convertMoney({ minorUnits: 1, currency: 'USD' }, rate({ rateScaled: 50_000_000 })).minorUnits).toBe(1)
    expect(convertMoney({ minorUnits: -1, currency: 'USD' }, rate({ rateScaled: 50_000_000 })).minorUnits).toBe(-1)
  })
  it('rejects currency mismatch, invalid pairs and unsafe rates', () => {
    expect(() => convertMoney({ minorUnits: 100, currency: 'EUR' }, rate())).toThrow()
    expect(() => validateExchangeRate(rate({ quoteCurrency: 'USD' }))).toThrow()
    expect(() => validateExchangeRate(rate({ rateScaled: Number.MAX_SAFE_INTEGER + 1 }))).toThrow()
  })
  it('rejects malformed or non-positive rate input', () => {
    expect(() => parseExchangeRateInput('0')).toThrow()
    expect(() => parseExchangeRateInput('1.123456789')).toThrow()
  })
})
