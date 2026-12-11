import { describe, expect, it } from 'vitest'
import { calculateAssetTradeAmounts, validateAssetTradeInput, validateAssetTradeLedgerPair, validateAssetTradeLedger, type AssetTradeInput } from './asset-trade'
import type { FinancialTransaction } from './transaction'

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


describe('asset trade ledger pairing', () => {
  const timestamp = '2026-12-11T12:00:00.000Z'
  const allocation = {
    tradeId: 'trade-1', holdingId: 'holding-btc', side: 'buy' as const,
    quantityScaled: 2_000_000, grossMinorUnits: 300000, feeMinorUnits: 500
  }
  const principal: FinancialTransaction = {
    id: 'principal-1', created_at: timestamp, updated_at: timestamp, deleted_at: null, owner_id: null,
    kind: 'expense', amount: { minorUnits: 300000, currency: 'USD' }, title: 'Varlık alımı',
    categoryId: null, accountId: 'cash-1', destinationAccountId: null, occurredAt: timestamp, note: null,
    assetTradeAllocation: { ...allocation, role: 'principal' }
  }
  const fee: FinancialTransaction = {
    id: 'fee-1', created_at: timestamp, updated_at: timestamp, deleted_at: null, owner_id: null,
    kind: 'expense', amount: { minorUnits: 500, currency: 'USD' }, title: 'Varlık işlem masrafı',
    categoryId: null, accountId: 'cash-1', destinationAccountId: null, occurredAt: timestamp, note: null,
    assetTradeAllocation: { ...allocation, role: 'fee' }
  }

  it('accepts a complete matching principal and fee pair', () => {
    expect(() => validateAssetTradeLedgerPair(principal, fee)).not.toThrow()
  })
  it('requires exactly one fee row when the trade metadata declares a fee', () => {
    expect(() => validateAssetTradeLedgerPair(principal)).toThrow()
    expect(() => validateAssetTradeLedgerPair({ ...principal, assetTradeAllocation: { ...principal.assetTradeAllocation!, feeMinorUnits: 0 } }, fee)).toThrow()
  })
  it('rejects mismatched IDs, accounts, currencies, dates, and fee amounts', () => {
    expect(() => validateAssetTradeLedgerPair(principal, { ...fee, assetTradeAllocation: { ...fee.assetTradeAllocation!, tradeId: 'other' } })).toThrow()
    expect(() => validateAssetTradeLedgerPair(principal, { ...fee, accountId: 'other-account' })).toThrow()
    expect(() => validateAssetTradeLedgerPair(principal, { ...fee, amount: { minorUnits: 500, currency: 'TRY' } })).toThrow()
    expect(() => validateAssetTradeLedgerPair(principal, { ...fee, occurredAt: '2026-12-12T12:00:00.000Z' })).toThrow()
    expect(() => validateAssetTradeLedgerPair(principal, { ...fee, amount: { minorUnits: 501, currency: 'USD' } })).toThrow()
  })
  it('validates every complete trade group and rejects orphan or duplicate rows', () => {
    expect(() => validateAssetTradeLedger([principal, fee])).not.toThrow()
    expect(() => validateAssetTradeLedger([principal])).toThrow(/Masraf tutarı/)
    expect(() => validateAssetTradeLedger([fee])).toThrow(/anapara/))
    expect(() => validateAssetTradeLedger([principal, fee, { ...fee, id: 'fee-duplicate' }])).toThrow(/tek bir anapara/)
  })
  it('rejects a fee row reusing the principal transaction ID', () => {
    expect(() => validateAssetTradeLedgerPair(principal, { ...fee, id: principal.id })).toThrow()
  })
})
