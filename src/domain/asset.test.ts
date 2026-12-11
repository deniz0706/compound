import { describe, expect, it } from 'vitest'
import { newRecordMetadata } from './record'
import {
  calculateAssetValuationValue, calculateAssetValue, goldProductFor, parseAssetQuantity, parseUnitPriceInput, resolveAssetKind,
  unitPriceToInput, unitPricesEqual, validateAssetHolding, validateAssetValuation, type AssetHolding, type AssetValuation
} from './asset'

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
    expect(calculateAssetValue(0, { minorUnits: 100, currency: 'TRY' })).toEqual({ minorUnits: 0, currency: 'TRY' })
  })
  it('rejects invalid quantity, price and timestamp', () => {
    expect(() => validateAssetValuation({ ...valuation, quantityScaled: 0 })).not.toThrow()
    expect(() => validateAssetValuation({ ...valuation, unitPrice: { minorUnits: -1, currency: 'TRY' } })).toThrow()
    expect(() => validateAssetValuation({ ...valuation, effectiveAt: 'yesterday' })).toThrow()
  })
})

describe('asset kinds and account links', () => {
  it('accepts silver as its own kind and an optional account link', () => {
    expect(() => validateAssetHolding({ ...holding, kind: 'silver', instrumentCode: 'XAG:GRAM', accountId: 'acc-1' })).not.toThrow()
    expect(() => validateAssetHolding({ ...holding, accountId: null })).not.toThrow()
    expect(() => validateAssetHolding({ ...holding, accountId: '  ' })).toThrow()
    expect(() => validateAssetHolding({ ...holding, kind: 'bond' as never })).toThrow()
  })
  it('resolves legacy silver holdings stored as "other"', () => {
    expect(resolveAssetKind({ kind: 'other', instrumentCode: 'XAG:GRAM', name: 'Gram gümüş' })).toBe('silver')
    expect(resolveAssetKind({ kind: 'other', instrumentCode: 'x', name: 'Gram gümüş' })).toBe('silver')
    expect(resolveAssetKind({ kind: 'other', instrumentCode: 'ARSA', name: 'Arsa' })).toBe('other')
    expect(resolveAssetKind({ kind: 'crypto', instrumentCode: 'CG:bitcoin', name: 'Bitcoin' })).toBe('crypto')
  })
  it('finds gold products case-insensitively', () => {
    expect(goldProductFor('GOLD:QUARTER:22K')?.grams).toBe(1.75)
    expect(goldProductFor('THYAO')).toBeNull()
  })
})

describe('high precision unit prices', () => {
  it('keeps sub-cent prices instead of rejecting them', () => {
    const parsed = parseUnitPriceInput('0,00001234', 'USD')
    expect(parsed).toEqual({ unitPrice: { minorUnits: 1234, currency: 'USD' }, extraDigits: 6 })
    expect(calculateAssetValue(parseAssetQuantity('1000000'), parsed.unitPrice, parsed.extraDigits)).toEqual({ minorUnits: 1234, currency: 'USD' })
  })
  it('parses Turkish and international separators', () => {
    expect(parseUnitPriceInput('2.500,25', 'TRY')).toEqual({ unitPrice: { minorUnits: 250025, currency: 'TRY' }, extraDigits: 0 })
    expect(parseUnitPriceInput('1.500', 'TRY').unitPrice.minorUnits).toBe(150000)
    expect(parseUnitPriceInput('0.5', 'USD').unitPrice.minorUnits).toBe(50)
    expect(parseUnitPriceInput('12,50000', 'USD').extraDigits).toBe(0)
  })
  it('rejects empty, zero and over-precise prices', () => {
    expect(() => parseUnitPriceInput('', 'USD')).toThrow()
    expect(() => parseUnitPriceInput('0', 'USD')).toThrow()
    expect(() => parseUnitPriceInput('0,12345678901', 'USD')).toThrow()
  })
  it('validates extra digits and compares prices across precisions', () => {
    expect(() => validateAssetValuation({ ...valuation, unitPriceExtraDigits: 9 })).toThrow()
    expect(() => validateAssetValuation({ ...valuation, unitPriceExtraDigits: 3 })).not.toThrow()
    expect(unitPricesEqual({ minorUnits: 13000, currency: 'USD' }, 0, { minorUnits: 130000, currency: 'USD' }, 1)).toBe(true)
    expect(unitPricesEqual({ minorUnits: 13000, currency: 'USD' }, 0, { minorUnits: 130001, currency: 'USD' }, 1)).toBe(false)
    expect(unitPriceToInput({ minorUnits: 1234, currency: 'USD' }, 6)).toBe('0,00001234')
  })
})
