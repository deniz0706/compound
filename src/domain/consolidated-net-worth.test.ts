import { describe, expect, it } from 'vitest'
import { calculateConsolidatedNetWorth, findApplicableRate } from './consolidated-net-worth'
import { newRecordMetadata } from './record'
import type { FinancialAccount } from './account'
import type { FinancialTransaction } from './transaction'
import type { ExchangeRate } from './exchange-rate'
import type { FinancialDebt } from './debt'
import type { AssetHolding, AssetValuation } from './asset'

const account = (id: string, currency: string, balance: number, type: 'bank' | 'credit' = 'bank'): FinancialAccount => ({
  ...newRecordMetadata(new Date('2026-01-01T00:00:00.000Z')), id, name: id, type,
  openingBalance: { minorUnits: balance, currency }, institution: null
})
const rate = (baseCurrency: string, quoteCurrency: string, rateScaled: number, effectiveAt: string): ExchangeRate => ({
  ...newRecordMetadata(new Date(effectiveAt)), baseCurrency, quoteCurrency, rateScaled, effectiveAt,
  source: 'manual', sourceLabel: null
})

describe('consolidated net worth', () => {
  it('converts foreign assets and subtracts foreign credit liabilities', () => {
    const accounts = [account('try', 'TRY', 100_000), account('usd', 'USD', 10_000), account('card', 'USD', 2_000, 'credit')]
    const result = calculateConsolidatedNetWorth(accounts, [], [rate('USD', 'TRY', 3_200_000_000, '2026-01-02T00:00:00.000Z')], 'TRY', new Date('2026-01-03T00:00:00.000Z'))
    expect(result).toMatchObject({ assetsMinorUnits: 420_000, liabilitiesMinorUnits: 64_000, netWorthMinorUnits: 356_000, complete: true })
  })
  it('converts a bank gold account balance from XAU using a recorded XAU/TRY quote', () => {
    const goldAccount = account('bank-gold', 'XAU', 2_500)
    const xauTry = rate('XAU', 'TRY', 300_000_000_000, '2026-01-02T00:00:00.000Z')
    const result = calculateConsolidatedNetWorth(
      [goldAccount], [], [xauTry], 'TRY', new Date('2026-01-03T00:00:00.000Z')
    )
    expect(result).toMatchObject({
      assetsMinorUnits: 7_500_000,
      netWorthMinorUnits: 7_500_000,
      missingCurrencies: [],
      complete: true
    })
  })
  it('includes personal liabilities and receivables without counting principal as income or expense', () => {
    const payable: FinancialDebt = {
      ...newRecordMetadata(new Date('2026-01-01T00:00:00.000Z')), id: 'loan',
      direction: 'payable', title: 'Kredi', counterparty: 'Banka',
      principal: { minorUnits: 100000, currency: 'TRY' }, originTransactionId: 'loan-origin',
      outstandingPrincipalMinorUnits: 80000, openedOn: '2026-01-01', dueOn: null,
      annualInterestBasisPoints: null, totalFeeMinorUnits: 0, status: 'active', note: null,
      repayments: [{ transactionId: 'loan-payment', amount: { minorUnits: 30000, currency: 'TRY' }, paidOn: '2026-02-01', principalMinorUnits: 20000, interestMinorUnits: 10000, feeMinorUnits: 0 }]
    }
    const receivable: FinancialDebt = {
      ...newRecordMetadata(new Date('2026-01-01T00:00:00.000Z')), id: 'lent',
      direction: 'receivable', title: 'Verdiğim borç', counterparty: 'Arkadaş',
      principal: { minorUnits: 50000, currency: 'TRY' }, originTransactionId: 'lent-origin',
      outstandingPrincipalMinorUnits: 40000, openedOn: '2026-01-01', dueOn: null,
      annualInterestBasisPoints: null, totalFeeMinorUnits: 0, status: 'active', note: null,
      repayments: [{ transactionId: 'lent-payment', amount: { minorUnits: 10000, currency: 'TRY' }, paidOn: '2026-02-01', principalMinorUnits: 10000, interestMinorUnits: 0, feeMinorUnits: 0 }]
    }
    const cash = account('cash', 'TRY', 100000)
    const movements: FinancialTransaction[] = [
      { ...newRecordMetadata(new Date('2026-01-01T12:00:00.000Z')), id: 'loan-origin', kind: 'income', amount: { minorUnits: 100000, currency: 'TRY' }, title: 'Kredi', accountId: 'cash', destinationAccountId: null, occurredAt: '2026-01-01T12:00:00.000Z', categoryId: null, note: null, debtAllocation: { debtId: 'loan', stage: 'origination', direction: 'payable', principalMinorUnits: 100000, interestMinorUnits: 0, feeMinorUnits: 0 } },
      { ...newRecordMetadata(new Date('2026-02-01T12:00:00.000Z')), id: 'loan-payment', kind: 'expense', amount: { minorUnits: 30000, currency: 'TRY' }, title: 'Kredi ödemesi', accountId: 'cash', destinationAccountId: null, occurredAt: '2026-02-01T12:00:00.000Z', categoryId: null, note: null, debtAllocation: { debtId: 'loan', stage: 'repayment', direction: 'payable', principalMinorUnits: 20000, interestMinorUnits: 10000, feeMinorUnits: 0 } },
      { ...newRecordMetadata(new Date('2026-01-01T12:00:00.000Z')), id: 'lent-origin', kind: 'expense', amount: { minorUnits: 50000, currency: 'TRY' }, title: 'Verilen borç', accountId: 'cash', destinationAccountId: null, occurredAt: '2026-01-01T12:00:00.000Z', categoryId: null, note: null, debtAllocation: { debtId: 'lent', stage: 'origination', direction: 'receivable', principalMinorUnits: 50000, interestMinorUnits: 0, feeMinorUnits: 0 } },
      { ...newRecordMetadata(new Date('2026-02-01T12:00:00.000Z')), id: 'lent-payment', kind: 'income', amount: { minorUnits: 10000, currency: 'TRY' }, title: 'Borç tahsilatı', accountId: 'cash', destinationAccountId: null, occurredAt: '2026-02-01T12:00:00.000Z', categoryId: null, note: null, debtAllocation: { debtId: 'lent', stage: 'repayment', direction: 'receivable', principalMinorUnits: 10000, interestMinorUnits: 0, feeMinorUnits: 0 } }
    ]
    const result = calculateConsolidatedNetWorth([cash], movements, [], 'TRY', new Date('2026-02-02T00:00:00.000Z'), [payable, receivable])
    expect(result).toMatchObject({ assetsMinorUnits: 170000, liabilitiesMinorUnits: 80000, netWorthMinorUnits: 90000, complete: true })
  })
  it('includes manually valued gold in net worth and flags stale prices', () => {
    const holding: AssetHolding = { ...newRecordMetadata(new Date('2026-01-01T00:00:00.000Z')), id: 'gold', name: '24 ayar gram altın', kind: 'gold', instrumentCode: 'gold:gram:24k', unit: 'gram', purity: '24 ayar', note: null }
    const valuation: AssetValuation = { ...newRecordMetadata(new Date('2026-01-01T00:00:00.000Z')), id: 'gold-price', holdingId: 'gold', quantityScaled: 2_500_000, unitPrice: { minorUnits: 650000, currency: 'TRY' }, effectiveAt: '2026-01-01T00:00:00.000Z', sourceLabel: 'Kuyumcu' }
    const result = calculateConsolidatedNetWorth([account('cash', 'TRY', 100000)], [], [], 'TRY', new Date('2026-01-07T00:00:00.000Z'), [], [holding], [valuation])
    expect(result).toMatchObject({ assetsMinorUnits: 1725000, netWorthMinorUnits: 1725000, complete: true, staleCurrencies: [], staleAssets: ['gold:gram:24k'] })
  })
  it('marks missing manual asset prices separately from missing FX rates', () => {
    const holding: AssetHolding = { ...newRecordMetadata(new Date('2026-01-01T00:00:00.000Z')), id: 'stock', name: 'Example equity', kind: 'equity', instrumentCode: 'EXMP', unit: 'share', purity: null, note: null }
    const result = calculateConsolidatedNetWorth([], [], [], 'TRY', new Date('2026-01-03T00:00:00.000Z'), [], [holding], [])
    expect(result).toMatchObject({ complete: false, missingCurrencies: [], missingAssets: ['EXMP'], staleCurrencies: [], staleAssets: [] })
  })
  it('uses inverse rates and never uses a future quote', () => {
    const old = rate('USD', 'TRY', 3_000_000_000, '2026-01-01T00:00:00.000Z')
    const future = rate('USD', 'TRY', 4_000_000_000, '2026-01-05T00:00:00.000Z')
    expect(findApplicableRate([old, future], 'TRY', 'USD', new Date('2026-01-03T00:00:00.000Z'))).toBe(old)
    const result = calculateConsolidatedNetWorth([account('try', 'TRY', 320_000)], [], [old], 'USD', new Date('2026-01-03T00:00:00.000Z'))
    expect(result.assetsMinorUnits).toBe(10_667)
  })
  it('marks totals incomplete when an account currency has no applicable rate', () => {
    const result = calculateConsolidatedNetWorth([account('try', 'TRY', 10_000), account('eur', 'EUR', 5_000)], [], [], 'TRY', new Date('2026-01-03T00:00:00.000Z'))
    expect(result).toMatchObject({ assetsMinorUnits: 10_000, complete: false, missingCurrencies: ['EUR'] })
  })
  it('prefers a manual quote over the provider quote for the same observation date', () => {
    const provider = { ...rate('USD', 'TRY', 3_100_000_000, '2026-01-02T00:00:00.000Z'), source: 'provider' as const, sourceLabel: 'ECB' }
    const manual = rate('USD', 'TRY', 3_250_000_000, '2026-01-02T00:00:00.000Z')
    expect(findApplicableRate([provider, manual], 'USD', 'TRY', new Date('2026-01-03T00:00:00.000Z'))).toBe(manual)
  })

  it('flags FX rates older than five calendar days without hiding the calculated total', () => {
    const stale = rate('USD', 'TRY', 3_200_000_000, '2026-01-01T00:00:00.000Z')
    const result = calculateConsolidatedNetWorth([account('usd', 'USD', 10_000)], [], [stale], 'TRY', new Date('2026-01-07T00:00:00.000Z'))
    expect(result).toMatchObject({ complete: true, staleCurrencies: ['USD'], netWorthMinorUnits: 320_000 })
  })

  it('does not flag a rate that is exactly five days old', () => {
    const recent = rate('USD', 'TRY', 3_200_000_000, '2026-01-02T00:00:00.000Z')
    const result = calculateConsolidatedNetWorth([account('usd', 'USD', 10_000)], [], [recent], 'TRY', new Date('2026-01-07T00:00:00.000Z'))
    expect(result.staleCurrencies).toEqual([])
  })

  it('ignores transactions after the reporting instant', () => {
    const tx: FinancialTransaction = {
      ...newRecordMetadata(new Date('2026-01-04T00:00:00.000Z')), title: 'future', kind: 'income',
      amount: { minorUnits: 5_000, currency: 'TRY' }, accountId: 'try', destinationAccountId: null, occurredAt: '2026-01-04T00:00:00.000Z', categoryId: null, note: null
    }
    const result = calculateConsolidatedNetWorth([account('try', 'TRY', 10_000)], [tx], [], 'TRY', new Date('2026-01-03T00:00:00.000Z'))
    expect(result.assetsMinorUnits).toBe(10_000)
  })
})
