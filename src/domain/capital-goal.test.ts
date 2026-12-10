import { describe, expect, it } from 'vitest'
import { calculateCapitalGoalProgress, calculateCapitalGoalHistory, calculateRequiredMonthlyContribution, validateCapitalGoal, type CapitalGoal } from './capital-goal'
import type { FinancialAccount } from './account'

const account: FinancialAccount = { id: 'a', created_at: '', updated_at: '', deleted_at: null, owner_id: null, name: 'Birikim', type: 'savings', openingBalance: { minorUnits: 50000, currency: 'TRY' }, institution: null }
const goal: CapitalGoal = { id: 'g', created_at: '', updated_at: '', deleted_at: null, owner_id: null, name: 'Acil durum fonu', kind: 'emergency', target: { minorUnits: 200000, currency: 'TRY' }, accountId: 'a', targetDate: null }

describe('capital goals', () => {
  it('calculates progress and remaining amount from linked account balance', () => {
    expect(calculateCapitalGoalProgress(goal, account, 75000)).toEqual({ currentMinorUnits: 75000, remainingMinorUnits: 125000, progressPercent: 37.5 })
  })
  it('caps progress and never treats negative balances as saved capital', () => {
    expect(calculateCapitalGoalProgress(goal, account, 300000).progressPercent).toBe(100)
    expect(calculateCapitalGoalProgress(goal, account, -100).currentMinorUnits).toBe(0)
  })
  it('rejects credit accounts and currency mismatches', () => {
    expect(() => validateCapitalGoal(goal, [{ ...account, type: 'credit' }])).toThrow()
    expect(() => validateCapitalGoal({ ...goal, target: { minorUnits: 1, currency: 'USD' } }, [account])).toThrow()
  })
  it('calculates the monthly contribution needed by the target month', () => {
    const dated = { ...goal, targetDate: '2027-03-15' }
    expect(calculateRequiredMonthlyContribution(dated, 50000, new Date('2027-01-10T12:00:00'))).toEqual({ minorUnits: 50000, monthsRemaining: 3 })
    expect(calculateRequiredMonthlyContribution(goal, 50000)).toBeNull()
  })

  it('uses the Istanbul month when UTC is still in the previous month', () => {
    const dated = { ...goal, targetDate: '2027-01-15' }
    expect(calculateRequiredMonthlyContribution(dated, 50000, new Date('2026-12-31T22:30:00.000Z'))).toEqual({
      minorUnits: 150000, monthsRemaining: 1
    })
    expect(() => validateCapitalGoal({ ...goal, targetDate: '2027-01-01' })).not.toThrow()
  })

  it('builds monthly history from income, expenses and transfers into the linked account', () => {
    const tx = (id: string, kind: 'income' | 'expense' | 'transfer', amount: number, occurredAt: string, accountId = 'a', destinationAccountId: string | null = null, deleted_at: string | null = null) => ({
      id, created_at: occurredAt, updated_at: occurredAt, deleted_at, owner_id: null,
      kind, amount: { minorUnits: amount, currency: 'TRY' }, title: id, categoryId: null,
      accountId, destinationAccountId, occurredAt, note: null
    } as const)
    const transactions = [
      tx('salary', 'income', 30000, '2026-01-10'),
      tx('expense', 'expense', 10000, '2026-02-10'),
      tx('transfer-in', 'transfer', 20000, '2026-02-20', 'other', 'a'),
      tx('deleted', 'expense', 50000, '2026-02-22', 'a', null, '2026-02-23T00:00:00.000Z'),
      tx('unrelated', 'income', 90000, '2026-02-25', 'other')
    ]
    expect(calculateCapitalGoalHistory(goal, account, transactions, new Date('2026-02-28T12:00:00'))).toEqual([
      { month: '2026-01', balanceMinorUnits: 80000, netChangeMinorUnits: 30000, contributionsMinorUnits: 30000, withdrawalsMinorUnits: 0 },
      { month: '2026-02', balanceMinorUnits: 90000, netChangeMinorUnits: 10000, contributionsMinorUnits: 20000, withdrawalsMinorUnits: 10000 }
    ])
  })
  it('returns a current-month point when there is no transaction history', () => {
    expect(calculateCapitalGoalHistory(goal, account, [], new Date('2026-12-09T12:00:00'))).toEqual([
      { month: '2026-12', balanceMinorUnits: 50000, netChangeMinorUnits: 0, contributionsMinorUnits: 0, withdrawalsMinorUnits: 0 }
    ])
  })
  it('rejects invalid target dates and non-positive targets', () => {
    expect(() => validateCapitalGoal({ ...goal, targetDate: '2026-02-30' })).toThrow()
    expect(() => validateCapitalGoal({ ...goal, target: { minorUnits: 0, currency: 'TRY' } })).toThrow()
  })
})
