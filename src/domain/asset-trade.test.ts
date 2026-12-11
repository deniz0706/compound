import { describe, expect, it } from 'vitest'
import { calculateAssetTradeAmounts, validateAssetTradeInput, type AssetTradeInput } from './asset-trade'

const base: AssetTradeInput = {
  side: 'buy',
  holdingId: 'holding-btc',
  quantityScaled: 2_000_000,
  executionUnitPrice: { minorUnits: 150000, currency: 'USD' },
  fees: { minorUnits: 500, currency: 'USD' },
  occurredAt: '2026-12-11T12:00:00.000Z'
}

describe('asset trade accounting amounts', () => {
  it('calculates a purchase as principal plus a separately recognized fee', () => {
    expect(calculateAssetTradeAmounts(base)).toEqual({
      gross: { minorUnits: 300000, currency: 'USD' },
      fees: { minorUnits: 500, currency: 'USD' },
      settlement: { minorUnits: 300500, currency: 'USD' }
    })
  })

  it('calculates a sale as gross proceeds less a separately recognized fee', () => {
    expect(calculateAssetTradeAmounts({ ...base, side: 'sell' })).toEqual({
      gross: { minorUnits: 300000, currency: 'USD' },
      fees: { minorUnits: 500, currency: 'USD' },
      settlement: { minorUnits: 299500, currency: 'USD' }
    })
  })

  it('supports fractional quantities and high precision token prices', () => {
    expect(calculateAssetTradeAmounts({
      ...base,
      quantityScaled: 1_500_000_000,
      executionUnitPrice: { minorUnits: 1234, currency: 'USD' },
      unitPriceExtraDigits: 6,
      fees: { minorUnits: 0, currency: 'USD' }
    }).gross).toEqual({ minorUnits: 2, currency: 'USD' })
  })

  it('rejects a sale whose fees consume all proceeds', () => {
    expect(() => calculateAssetTradeAmounts({
      ...base, side: 'sell', fees: { minorUnits: 300000, currency: 'USD' }
    })).toThrow(RangeError)
  })

  it('rejects invalid holding, quantity, currency, fee and timestamp', () => {
    expect(() => validateAssetTradeInput({ ...base, holdingId: ' ' })).toThrow()
    expect(() => validateAssetTradeInput({ ...base, quantityScaled: 0 })).toThrow()
    expect(() => validateAssetTradeInput({ ...base, fees: { minorUnits: -1, currency: 'USD' } })).toThrow()
    expect(() => validateAssetTradeInput({ ...base, fees: { minorUnits: 10, currency: 'TRY' } })).toThrow()
    expect(() => validateAssetTradeInput({ ...base, occurredAt: 'yesterday' })).toThrow()
  })
})
