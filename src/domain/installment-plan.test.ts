import { describe, expect, it } from 'vitest'
import { createInstallmentPlan, validateInstallmentPlan } from './installment-plan'

describe('installment plans', () => {
  it('distributes minor-unit remainders without losing money', () => {
    const plan = createInstallmentPlan(10001, 3, '2026-12-31')
    expect(plan.installments.map(item => item.amountMinorUnits)).toEqual([3334, 3334, 3333])
    expect(plan.installments.reduce((sum, item) => sum + item.amountMinorUnits, 0)).toBe(10001)
  })
  it('clamps month-end dates without drifting subsequent months', () => {
    const plan = createInstallmentPlan(12000, 3, '2027-01-31')
    expect(plan.installments.map(item => item.dueOn)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31'])
  })
  it('rejects invalid dates and counts', () => {
    expect(() => createInstallmentPlan(1000, 1, '2026-12-01')).toThrow()
    expect(() => createInstallmentPlan(1000, 3, '2026-02-30')).toThrow()
  })
  it('validates that schedule equals the purchase total', () => {
    const plan = createInstallmentPlan(9000, 3, '2026-12-10')
    expect(() => validateInstallmentPlan(plan, 9000)).not.toThrow()
    expect(() => validateInstallmentPlan(plan, 9001)).toThrow()
  })
})
