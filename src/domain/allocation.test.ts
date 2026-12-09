import { describe, expect, it } from 'vitest'
import { calculateIncomeAllocation, validateAllocationRule, type AllocationRule } from './allocation'

const rule: AllocationRule = { id: 'r', created_at: '', updated_at: '', deleted_at: null, owner_id: null, currency: 'TRY', spendingBasisPoints: 5000, emergencyBasisPoints: 2000, investmentBasisPoints: 3000 }

describe('income allocation', () => {
  it('reserves obligations before splitting the remaining income', () => {
    const result = calculateIncomeAllocation({ minorUnits: 1000000, currency: 'TRY' }, [{ minorUnits: 200000, currency: 'TRY' }], rule)
    expect(result.obligationsReserved.minorUnits).toBe(200000)
    expect(result.spending.minorUnits).toBe(400000)
    expect(result.emergency.minorUnits).toBe(160000)
    expect(result.investment.minorUnits).toBe(240000)
    expect(result.obligationShortfall.minorUnits).toBe(0)
  })
  it('reports when obligations exceed income and allocates nothing else', () => {
    const result = calculateIncomeAllocation({ minorUnits: 10000, currency: 'TRY' }, [{ minorUnits: 15000, currency: 'TRY' }], rule)
    expect(result.obligationsReserved.minorUnits).toBe(10000)
    expect(result.distributable.minorUnits).toBe(0)
    expect(result.obligationShortfall.minorUnits).toBe(5000)
    expect(result.investment.minorUnits).toBe(0)
  })
  it('keeps every minor unit after percentage rounding', () => {
    const result = calculateIncomeAllocation({ minorUnits: 101, currency: 'TRY' }, [], rule)
    expect(result.spending.minorUnits + result.emergency.minorUnits + result.investment.minorUnits).toBe(101)
  })
  it('rejects mixed currencies and invalid percentages', () => {
    expect(() => calculateIncomeAllocation({ minorUnits: 100, currency: 'TRY' }, [{ minorUnits: 10, currency: 'USD' }], rule)).toThrow()
    expect(() => validateAllocationRule({ ...rule, investmentBasisPoints: 2000 })).toThrow()
  })
})
