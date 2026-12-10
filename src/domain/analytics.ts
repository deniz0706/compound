import type { Money } from './money'

/** Net income retained after recorded expenses, expressed as a percentage of income. Returns null when income is zero. */
export function calculateSavingsRate(income: Money, expenses: Money[]): number | null {
  if (!Number.isSafeInteger(income.minorUnits) || income.minorUnits < 0) {
    throw new RangeError('Income must be a non-negative safe integer.')
  }
  let expenseTotal = 0
  for (const expense of expenses) {
    if (expense.currency !== income.currency) throw new TypeError('Income and expenses must use the same currency.')
    if (!Number.isSafeInteger(expense.minorUnits) || expense.minorUnits < 0) {
      throw new RangeError('Expenses must be non-negative safe integers.')
    }
    expenseTotal += expense.minorUnits
    if (!Number.isSafeInteger(expenseTotal)) throw new RangeError('Expense total exceeds the safe integer range.')
  }
  if (income.minorUnits === 0) return null
  return (income.minorUnits - expenseTotal) / income.minorUnits * 100
}
