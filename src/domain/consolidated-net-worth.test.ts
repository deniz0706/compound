import { describe, expect, it } from 'vitest'
import { calculateConsolidatedNetWorth, findApplicableRate } from './consolidated-net-worth'
import { newRecordMetadata } from './record'
import type { FinancialAccount } from './account'
import type { FinancialTransaction } from './transaction'
import type { ExchangeRate } from './exchange-rate'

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
