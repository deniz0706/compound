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

import { calculateNetWorthHistory } from './analytics'
import type { FinancialAccount } from './account'
import type { FinancialTransaction } from './transaction'
import type { FinancialDebt } from './debt'
import type { AssetHolding, AssetValuation } from './asset'

const metadata = (id: string, created = '2026-01-01T00:00:00.000Z') => ({
  id, created_at: created, updated_at: created, deleted_at: null, owner_id: null
})
const account = (id: string, type: FinancialAccount['type'], opening: number): FinancialAccount => ({
  ...metadata(id), name: id, type, openingBalance: { minorUnits: opening, currency: 'TRY' }, institution: null
})
const transaction = (id: string, kind: FinancialTransaction['kind'], amount: number, accountId: string, occurredAt: string, destinationAccountId: string | null = null): FinancialTransaction => ({
  ...metadata(id, occurredAt), kind, amount: { minorUnits: amount, currency: 'TRY' }, title: id,
  categoryId: null, accountId, destinationAccountId, occurredAt, note: null
})

describe('calculateNetWorthHistory', () => {
  it('reconstructs assets and card liabilities at each month end', () => {
    const bank = account('bank', 'bank', 10000)
    const card = account('card', 'credit', 0)
    const savings = account('savings', 'savings', 2000)
    const rows = calculateNetWorthHistory([bank, card, savings], [
      transaction('salary', 'income', 5000, 'bank', '2026-12-05T12:00:00.000Z'),
      transaction('purchase', 'expense', 2000, 'card', '2026-12-06T12:00:00.000Z'),
      transaction('move-out', 'transfer', 3000, 'bank', '2026-12-07T12:00:00.000Z', 'savings')
    ], 'TRY', new Date('2026-12-10T12:00:00.000Z'), 2)
    expect(rows).toEqual([
      { month: '2026-11', assetsMinorUnits: 12000, liabilitiesMinorUnits: 0, netWorthMinorUnits: 12000, missingCurrencies: [], missingAssets: [], complete: true },
      { month: '2026-12', assetsMinorUnits: 17000, liabilitiesMinorUnits: 2000, netWorthMinorUnits: 15000, missingCurrencies: [], missingAssets: [], complete: true }
    ])
  })

  it('reconstructs manually valued assets using the price effective at each month end', () => {
    const holding: AssetHolding = { ...metadata('gold', '2026-11-01T00:00:00.000Z'), name: '24 ayar gram altın', kind: 'gold', instrumentCode: 'gold:gram:24k', unit: 'gram', purity: '24 ayar', note: null }
    const first: AssetValuation = { ...metadata('gold-price-nov', '2026-11-10T00:00:00.000Z'), holdingId: 'gold', quantityScaled: 2_000_000, unitPrice: { minorUnits: 600000, currency: 'TRY' }, effectiveAt: '2026-11-10T00:00:00.000Z', sourceLabel: 'Kuyumcu' }
    const second: AssetValuation = { ...metadata('gold-price-dec', '2026-12-05T00:00:00.000Z'), holdingId: 'gold', quantityScaled: 2_000_000, unitPrice: { minorUnits: 650000, currency: 'TRY' }, effectiveAt: '2026-12-05T00:00:00.000Z', sourceLabel: 'Kuyumcu' }
    const rows = calculateNetWorthHistory([], [], 'TRY', new Date('2026-12-10T12:00:00.000Z'), 2, [], [], [holding], [first, second])
    expect(rows.map(row => row.netWorthMinorUnits)).toEqual([1200000, 1300000])
  })

  it('reconstructs debt principal at each historical cutoff date', () => {
    const bank = account('bank', 'bank', 10000)
    const debt: FinancialDebt = {
      ...metadata('loan', '2026-11-15T00:00:00.000Z'), direction: 'payable',
      title: 'Kredi', counterparty: 'Banka', principal: { minorUnits: 10000, currency: 'TRY' },
      originTransactionId: 'loan-origin', outstandingPrincipalMinorUnits: 7000,
      openedOn: '2026-11-15', dueOn: null, annualInterestBasisPoints: null,
      totalFeeMinorUnits: 0, status: 'active', note: null,
      repayments: [{ transactionId: 'loan-payment', amount: { minorUnits: 4000, currency: 'TRY' }, paidOn: '2026-12-05', principalMinorUnits: 3000, interestMinorUnits: 1000, feeMinorUnits: 0 }]
    }
    const origin: FinancialTransaction = {
      ...metadata('loan-origin', '2026-11-15T12:00:00.000Z'), kind: 'income',
      amount: { minorUnits: 10000, currency: 'TRY' }, title: 'Kredi kullanımı',
      categoryId: null, accountId: 'bank', destinationAccountId: null, occurredAt: '2026-11-15T12:00:00.000Z', note: null,
      debtAllocation: { debtId: 'loan', stage: 'origination', direction: 'payable', principalMinorUnits: 10000, interestMinorUnits: 0, feeMinorUnits: 0 }
    }
    const payment: FinancialTransaction = {
      ...metadata('loan-payment', '2026-12-05T12:00:00.000Z'), kind: 'expense',
      amount: { minorUnits: 4000, currency: 'TRY' }, title: 'Kredi ödemesi',
      categoryId: null, accountId: 'bank', destinationAccountId: null, occurredAt: '2026-12-05T12:00:00.000Z', note: null,
      debtAllocation: { debtId: 'loan', stage: 'repayment', direction: 'payable', principalMinorUnits: 3000, interestMinorUnits: 1000, feeMinorUnits: 0 }
    }
    const rows = calculateNetWorthHistory([bank], [origin, payment], 'TRY', new Date('2026-12-10T12:00:00.000Z'), 2, [], [debt])
    expect(rows.map(row => row.netWorthMinorUnits)).toEqual([10000, 9000])
    expect(rows.map(row => row.liabilitiesMinorUnits)).toEqual([10000, 7000])
  })

  it('excludes deleted transactions, future-created accounts, and other currencies', () => {
    const bank = account('bank', 'bank', 10000)
    const future = account('future', 'bank', 9000)
    future.created_at = '2026-12-20T00:00:00.000Z'
    const usd = { ...account('usd', 'bank', 5000), openingBalance: { minorUnits: 5000, currency: 'USD' } }
    const deleted = { ...transaction('deleted', 'income', 3000, 'bank', '2026-12-05T12:00:00.000Z'), deleted_at: '2026-12-08T00:00:00.000Z' }
    const rows = calculateNetWorthHistory([bank, future, usd], [deleted], 'TRY', new Date('2026-12-10T12:00:00.000Z'), 1)
    expect(rows[0].netWorthMinorUnits).toBe(10000)
  })

  it('converts foreign account balances with the rate available at each month end', () => {
    const usd = { ...account('usd', 'bank', 10000), openingBalance: { minorUnits: 10000, currency: 'USD' } }
    const rates = [{
      ...metadata('old-rate', '2026-11-01T00:00:00.000Z'),
      baseCurrency: 'USD', quoteCurrency: 'TRY', rateScaled: 3_000_000_000,
      effectiveAt: '2026-11-01T00:00:00.000Z', source: 'manual' as const, sourceLabel: 'Kasım kuru'
    }, {
      ...metadata('new-rate', '2026-12-01T00:00:00.000Z'),
      baseCurrency: 'USD', quoteCurrency: 'TRY', rateScaled: 3_200_000_000,
      effectiveAt: '2026-12-01T00:00:00.000Z', source: 'manual' as const, sourceLabel: 'Aralık kuru'
    }]
    const rows = calculateNetWorthHistory([usd], [], 'TRY', new Date('2026-12-10T12:00:00.000Z'), 2, rates)
    expect(rows.map(row => row.netWorthMinorUnits)).toEqual([300000, 320000])
    expect(rows.every(row => row.complete)).toBe(true)
  })

  it('flags a missing historical exchange rate instead of inventing a value', () => {
    const usd = { ...account('usd', 'bank', 10000), openingBalance: { minorUnits: 10000, currency: 'USD' } }
    const rows = calculateNetWorthHistory([usd], [], 'TRY', new Date('2026-12-10T12:00:00.000Z'), 1, [])
    expect(rows[0]).toMatchObject({ netWorthMinorUnits: 0, complete: false, missingCurrencies: ['USD'] })
  })

  it('validates the requested history range', () => {
    expect(() => calculateNetWorthHistory([], [], 'TRY', new Date(), 0)).toThrow(RangeError)
  })
})
