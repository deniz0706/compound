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
  const match = /^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(budget.startsOn)
  const date = match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : null
  if (!match || !date || date.getUTCFullYear() !== Number(match[1]) || date.getUTCMonth() + 1 !== Number(match[2]) || date.getUTCDate() !== Number(match[3])) {
    throw new TypeError('Budget start date must be a valid ISO calendar date.')
  }
  if (!Number.isSafeInteger(budget.amount.minorUnits) || budget.amount.minorUnits <= 0) {
    throw new RangeError('Budget amount must be a positive safe integer.')
  }
}
