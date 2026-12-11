import type { Money } from './money'
import type { RecordMetadata } from './record'
import type { FinancialCategory } from './category'
import { getCategoryDescendantIds } from './category'
import { getRecognizedTransactionAmountMinorUnits, type FinancialTransaction } from './transaction'

export type BudgetPeriod = 'monthly'

export interface CategoryBudget extends RecordMetadata {
  categoryId: string
  amount: Money
  period: BudgetPeriod
  startsOn: string
  includeDescendants?: boolean
}

export function validateBudget(budget: CategoryBudget): void {
  if (!budget.categoryId.trim()) throw new TypeError('Budget category is required.')
  if (budget.period !== 'monthly') throw new TypeError('Unsupported budget period.')
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(budget.startsOn)
  const date = match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : null
  if (!match || !date || date.getUTCFullYear() !== Number(match[1]) || date.getUTCMonth() + 1 !== Number(match[2]) || date.getUTCDate() !== Number(match[3])) {
    throw new TypeError('Budget start date must be a valid ISO calendar date.')
  }
  if (!Number.isSafeInteger(budget.amount.minorUnits) || budget.amount.minorUnits <= 0) {
    throw new RangeError('Budget amount must be a positive safe integer.')
  }
}

export function calculateBudgetSpent(
  budget: CategoryBudget,
  categories: FinancialCategory[],
  transactions: FinancialTransaction[]
): number {
  const categoryIds = new Set(budget.includeDescendants
    ? getCategoryDescendantIds(categories, budget.categoryId)
    : [budget.categoryId])
  let total = 0
  for (const transaction of transactions) {
    if (transaction.deleted_at !== null || transaction.kind !== 'expense' || transaction.amount.currency !== budget.amount.currency) continue
    if (transaction.debtAllocation) {
      const recognized = getRecognizedTransactionAmountMinorUnits(transaction)
      if (categoryIds.has(transaction.categoryId ?? '') && !Number.isSafeInteger(total + recognized)) throw new RangeError('Budget spend exceeds the safe integer range.')
      if (categoryIds.has(transaction.categoryId ?? '')) total += recognized
      continue
    }
    if (transaction.splits) {
      for (const split of transaction.splits) {
        if (!categoryIds.has(split.categoryId ?? '')) continue
        if (!Number.isSafeInteger(total + split.amountMinorUnits)) throw new RangeError('Budget spend exceeds the safe integer range.')
        total += split.amountMinorUnits
      }
      continue
    }
    if (!categoryIds.has(transaction.categoryId ?? '')) continue
    if (!Number.isSafeInteger(total + transaction.amount.minorUnits)) throw new RangeError('Budget spend exceeds the safe integer range.')
    total += transaction.amount.minorUnits
  }
  return total
}
