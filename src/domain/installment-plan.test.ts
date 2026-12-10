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
  it('tracks partial and complete repayment evidence without changing the purchase total', () => {
    const plan = createInstallmentPlan(9000, 3, '2026-12-10')
    const partial = {
      ...plan,
      installments: plan.installments.map((item, index) => index === 0 ? {
        ...item,
        payments: [{ transactionId: 'repayment-1', amountMinorUnits: 1000, paidAt: '2026-12-20T10:00:00.000Z' }]
      } : item)
    }
    expect(() => validateInstallmentPlan(partial, 9000)).not.toThrow()
    const complete = {
      ...partial,
      installments: partial.installments.map((item, index) => index === 0 ? {
        ...item,
        status: 'paid' as const,
        paidAt: '2026-12-20T10:00:00.000Z',
        payments: [{ transactionId: 'repayment-1', amountMinorUnits: 3000, paidAt: '2026-12-20T10:00:00.000Z' }]
      } : item)
    }
    expect(() => validateInstallmentPlan(complete, 9000)).not.toThrow()
  })

  it('rejects duplicate, over-allocated, and falsely fully-paid installment matches', () => {
    const plan = createInstallmentPlan(9000, 3, '2026-12-10')
    const duplicate = {
      ...plan,
      installments: plan.installments.map((item, index) => index === 0 ? {
        ...item,
        payments: [
          { transactionId: 'same-transfer', amountMinorUnits: 1000, paidAt: '2026-12-20T10:00:00.000Z' },
          { transactionId: 'same-transfer', amountMinorUnits: 1000, paidAt: '2026-12-20T10:00:00.000Z' }
        ]
      } : item)
    }
    expect(() => validateInstallmentPlan(duplicate, 9000)).toThrow('same payment transfer')
    const overAllocated = {
      ...plan,
      installments: plan.installments.map((item, index) => index === 0 ? {
        ...item,
        payments: [{ transactionId: 'too-much', amountMinorUnits: 3001, paidAt: '2026-12-20T10:00:00.000Z' }]
      } : item)
    }
    expect(() => validateInstallmentPlan(overAllocated, 9000)).toThrow('cannot exceed')
    const falselyPaid = {
      ...plan,
      installments: plan.installments.map((item, index) => index === 0 ? {
        ...item,
        status: 'paid' as const,
        paidAt: '2026-12-20T10:00:00.000Z',
        payments: [{ transactionId: 'partial', amountMinorUnits: 1000, paidAt: '2026-12-20T10:00:00.000Z' }]
      } : item)
    }
    expect(() => validateInstallmentPlan(falselyPaid, 9000)).toThrow('partially matched')
  })

})
