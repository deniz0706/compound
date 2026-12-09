import type { Money } from './money'
import type { RecordMetadata } from './record'

export type BudgetPeriod = 'monthly'

export interface CategoryBudget extends RecordMetadata {
  categoryId: string
  amount: Money
  period: BudgetPeriod
  startsOn: string
}

export function validateBudget(budget: CategoryBudget): void {
  if (!budget.categoryId.trim()) throw new TypeError('Budget category is required.')
  if (budget.period !== 'monthly') throw new TypeError('Unsupported budget period.')
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(budget.startsOn) || Number.isNaN(Date.parse(budget.startsOn))) {
    throw new TypeError('Budget start date must be a valid ISO calendar date.')
  }
  if (!Number.isSafeInteger(budget.amount.minorUnits) || budget.amount.minorUnits <= 0) {
    throw new RangeError('Budget amount must be a positive safe integer.')
  }
}
