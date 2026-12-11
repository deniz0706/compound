import { describe, expect, it } from 'vitest'
import { newRecordMetadata } from './record'
import { calculateAssetValuationValue, calculateAssetValue, parseAssetQuantity, validateAssetHolding, validateAssetValuation, type AssetHolding, type AssetValuation } from './asset'

const holding: AssetHolding = { ...newRecordMetadata(), name: '24 Ayar Gram Altın', kind: 'gold', instrumentCode: 'gold:gram:24k', unit: 'gram', purity: '24 ayar', note: null }
const valuation: AssetValuation = { ...newRecordMetadata(), holdingId: holding.id, quantityScaled: 2_500_000, unitPrice: { minorUnits: 650000, currency: 'TRY' }, effectiveAt: '2026-12-11T12:00:00.000Z', sourceLabel: 'Manuel' }

describe('asset holdings and dated valuations', () => {
  it('validates instrument identity separately from ISO currency codes', () => {
    expect(() => validateAssetHolding(holding)).not.toThrow()
    expect(() => validateAssetHolding({ ...holding, instrumentCode: '' })).toThrow()
  })
  it('calculates fractional quantity times unit price in exact minor units', () => {
    expect(calculateAssetValuationValue(valuation)).toEqual({ minorUnits: 1625000, currency: 'TRY' })
    expect(parseAssetQuantity('0,125')).toBe(125000)
  })
  it('calculates the live portfolio total directly from entered quantity and unit price', () => {
    expect(calculateAssetValue(parseAssetQuantity('0,5'), { minorUnits: 2_000_000, currency: 'TRY' })).toEqual({ minorUnits: 1_000_000, currency: 'TRY' })
    expect(() => calculateAssetValue(0, { minorUnits: 100, currency: 'TRY' })).toThrow()
  })
  it('rejects invalid quantity, price and timestamp', () => {
    expect(() => validateAssetValuation({ ...valuation, quantityScaled: 0 })).toThrow()
    expect(() => validateAssetValuation({ ...valuation, unitPrice: { minorUnits: -1, currency: 'TRY' } })).toThrow()
    expect(() => validateAssetValuation({ ...valuation, effectiveAt: 'yesterday' })).toThrow()
  })
})
