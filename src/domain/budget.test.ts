import { describe, expect, it } from 'vitest'
import { calculateBudgetSpent, validateBudget, type CategoryBudget } from './budget'
import { createSystemCategories } from './category'
import { newRecordMetadata } from './record'
import type { FinancialTransaction } from './transaction'

const categories = createSystemCategories()
const parent = categories.find(item => item.name === 'Market')!
const child = { ...newRecordMetadata(), name: 'Evcil hayvan', kind: 'expense' as const, parentId: parent.id, color: '#123456', icon: 'paw-print', sortOrder: 20, archivedAt: null, isSystem: false }
const budget: CategoryBudget = { ...newRecordMetadata(), categoryId: parent.id, amount: { minorUnits: 10000, currency: 'TRY' }, period: 'monthly', startsOn: '2026-12-01', includeDescendants: true }
const transaction = (id: string, categoryId: string, amount: number): FinancialTransaction => ({
  ...newRecordMetadata(), id, kind: 'expense', amount: { minorUnits: amount, currency: 'TRY' }, title: id,
  categoryId, accountId: 'account', destinationAccountId: null, occurredAt: '2026-12-10T10:00:00.000Z', note: null
})

describe('category budgets', () => {
  it('validates positive monthly budget limits', () => {
    expect(() => validateBudget(budget)).not.toThrow()
    expect(() => validateBudget({ ...budget, amount: { minorUnits: 0, currency: 'TRY' } })).toThrow()
  })

  it('includes child category spending when requested', () => {
    expect(calculateBudgetSpent(budget, [...categories, child], [
      transaction('parent', parent.id, 2000),
      transaction('child', child.id, 3000),
      transaction('other', categories.find(item => item.name === 'Ulaşım')!.id, 9000)
    ])).toBe(5000)
  })

  it('counts debt interest and fees but excludes principal from budgets', () => {
    const debtExpense: FinancialTransaction = {
      ...transaction('debt-payment', parent.id, 10000),
      debtAllocation: { debtId: 'loan', stage: 'repayment', direction: 'payable', principalMinorUnits: 8000, interestMinorUnits: 1500, feeMinorUnits: 500 }
    }
    const debtOrigination: FinancialTransaction = {
      ...transaction('debt-origin', parent.id, 50000),
      kind: 'income',
      debtAllocation: { debtId: 'loan', stage: 'origination', direction: 'payable', principalMinorUnits: 50000, interestMinorUnits: 0, feeMinorUnits: 0 }
    }
    expect(calculateBudgetSpent({ ...budget, includeDescendants: false }, categories, [debtExpense, debtOrigination])).toBe(2000)
  })

  it('excludes child categories when includeDescendants is false', () => {
    expect(calculateBudgetSpent({ ...budget, includeDescendants: false }, [...categories, child], [
      transaction('parent', parent.id, 2000), transaction('child', child.id, 3000)
    ])).toBe(2000)
  })
})

describe('split transaction budget allocation',()=>{
 it('counts only the split amount assigned to the budget category',()=>{
  const row={...transaction('split',parent.id,10000),categoryId:null,splits:[{categoryId:parent.id,amountMinorUnits:6500},{categoryId:categories.find(item=>item.name==='Ulaşım')!.id,amountMinorUnits:3500}]}
  expect(calculateBudgetSpent({...budget,includeDescendants:false},categories,[row])).toBe(6500)
 })
})
