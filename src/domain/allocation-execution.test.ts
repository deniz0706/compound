import { describe, expect, it } from 'vitest'
import { buildAllocationTransfers } from './allocation-execution'
import type { FinancialAccount } from './account'
import type { CapitalGoal } from './capital-goal'

const source: FinancialAccount = { id: 'source', created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', deleted_at: null, owner_id: null, name: 'Maaş', type: 'bank', openingBalance: { minorUnits: 1000000, currency: 'TRY' }, institution: null }
const emergencyAccount: FinancialAccount = { ...source, id: 'emergency-account', name: 'Acil durum' }
const investmentAccount: FinancialAccount = { ...source, id: 'investment-account', name: 'Yatırım' }
const emergencyGoal: CapitalGoal = { id: 'emergency', created_at: source.created_at, updated_at: source.updated_at, deleted_at: null, owner_id: null, name: 'Acil durum fonu', kind: 'emergency', target: { minorUnits: 500000, currency: 'TRY' }, accountId: emergencyAccount.id, targetDate: null }
const investmentGoal: CapitalGoal = { ...emergencyGoal, id: 'investment', name: 'Yatırım sermayesi', kind: 'investment', accountId: investmentAccount.id }
const accounts = [source, emergencyAccount, investmentAccount]
const rule = { spendingBasisPoints: 5000, emergencyBasisPoints: 2000, investmentBasisPoints: 3000 }
const occurredAt = '2026-12-11T12:00:00.000Z'

describe('allocation execution', () => {
  it('uses one transfer builder and reserves obligations before splitting', () => {
    const result = buildAllocationTransfers({ amount: { minorUnits: 100000, currency: 'TRY' }, obligations: [{ minorUnits: 20000, currency: 'TRY' }], rule, sourceAccount: source, emergencyGoal, investmentGoal, accounts, occurredAt, note: 'Test' })
    expect(result.split.distributable.minorUnits).toBe(80000)
    expect(result.transfers.map(item => item.amount.minorUnits)).toEqual([16000, 24000])
    expect(result.transfers.every(item => item.kind === 'transfer' && item.accountId === source.id)).toBe(true)
  })

  it('rejects a missing destination only when its share is non-zero', () => {
    expect(() => buildAllocationTransfers({ amount: { minorUnits: 10000, currency: 'TRY' }, rule, sourceAccount: source, investmentGoal, accounts, occurredAt, note: 'Test' })).toThrow(/Acil durum/)
    expect(() => buildAllocationTransfers({ amount: { minorUnits: 10000, currency: 'TRY' }, rule: { spendingBasisPoints: 10000, emergencyBasisPoints: 0, investmentBasisPoints: 0 }, sourceAccount: source, accounts, occurredAt, note: 'Test' }).transfers).not.toThrow()
  })

  it('rejects source/destination identity and currency mismatch', () => {
    expect(() => buildAllocationTransfers({ amount: { minorUnits: 10000, currency: 'TRY' }, rule, sourceAccount: source, emergencyGoal: { ...emergencyGoal, accountId: source.id }, investmentGoal, accounts, occurredAt, note: 'Test' })).toThrow(/aynı olamaz/)
    expect(() => buildAllocationTransfers({ amount: { minorUnits: 10000, currency: 'USD' }, rule, sourceAccount: source, emergencyGoal, investmentGoal, accounts, occurredAt, note: 'Test' })).toThrow(/kaynak hesabı/)
  })
})
