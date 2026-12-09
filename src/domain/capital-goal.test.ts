import { describe, expect, it } from 'vitest'
import { calculateCapitalGoalProgress, calculateRequiredMonthlyContribution, validateCapitalGoal, type CapitalGoal } from './capital-goal'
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
  it('rejects invalid target dates and non-positive targets', () => {
    expect(() => validateCapitalGoal({ ...goal, targetDate: '2026-02-30' })).toThrow()
    expect(() => validateCapitalGoal({ ...goal, target: { minorUnits: 0, currency: 'TRY' } })).toThrow()
  })
})
