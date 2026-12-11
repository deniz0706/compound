import { describe, expect, it } from 'vitest'
import { newRecordMetadata } from './record'
import { EXCHANGE_RATE_SCALE, type ExchangeRate } from './exchange-rate'
import { convertAssetChartValue, convertAssetDisplayValue, sumAssetDisplayValues } from './asset-display'

function rate(baseCurrency: string, quoteCurrency: string, value: number): ExchangeRate {
  return { ...newRecordMetadata(), baseCurrency, quoteCurrency, rateScaled: value * EXCHANGE_RATE_SCALE, effectiveAt: '2026-12-10T00:00:00.000Z', source: 'provider', sourceLabel: 'test' }
}

describe('asset display currency', () => {
  it('converts native asset values using a saved direct rate', () => {
    expect(convertAssetDisplayValue({ minorUnits: 10000, currency: 'USD' }, 'TRY', [rate('USD', 'TRY', 40)], new Date('2026-12-11T00:00:00.000Z')))
      .toEqual({ minorUnits: 400000, currency: 'TRY' })
  })

  it('uses the inverse of a saved pair when needed', () => {
    expect(convertAssetDisplayValue({ minorUnits: 400000, currency: 'TRY' }, 'USD', [rate('USD', 'TRY', 40)], new Date('2026-12-11T00:00:00.000Z')))
      .toEqual({ minorUnits: 10000, currency: 'USD' })
  })

  it('does not invent a conversion when the rate is missing', () => {
    expect(convertAssetDisplayValue({ minorUnits: 10000, currency: 'USD' }, 'EUR', [], new Date())).toBeNull()
  })

  it('converts TRY chart values using the selected display currency', () => {
    expect(convertAssetChartValue(400, 'USD', [rate('USD', 'TRY', 40)], new Date('2026-12-11T00:00:00.000Z'))).toBe(10)
    expect(convertAssetChartValue(400, 'EUR', [], new Date())).toBeNull()
  })

  it('sums only values in the same selected currency', () => {
    expect(sumAssetDisplayValues([{ minorUnits: 100, currency: 'EUR' }, { minorUnits: 250, currency: 'EUR' }]))
      .toEqual({ minorUnits: 350, currency: 'EUR' })
    expect(() => sumAssetDisplayValues([{ minorUnits: 100, currency: 'EUR' }, { minorUnits: 100, currency: 'USD' }])).toThrow()
  })
})
