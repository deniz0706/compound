import type { FinancialAccount } from './account'
import type { FinancialCategory } from './category'
import type { FinancialTransaction, TransactionKind } from './transaction'

export interface TransactionFilterOptions {
  search: string
  kind: 'all' | TransactionKind
  accountId: string
}

export function filterTransactions(
  transactions: FinancialTransaction[],
  accounts: FinancialAccount[],
  categories: FinancialCategory[],
  options: TransactionFilterOptions
): FinancialTransaction[] {
  const query = options.search.trim().toLocaleLowerCase('tr-TR')
  return transactions.filter(item => {
    if (options.kind !== 'all' && item.kind !== options.kind) return false
    if (options.accountId !== 'all' && item.accountId !== options.accountId && item.destinationAccountId !== options.accountId) return false
    if (!query) return true
    const categoryName = categories.find(category => category.id === item.categoryId)?.name ?? ''
    const sourceName = accounts.find(account => account.id === item.accountId)?.name ?? ''
    const destinationName = accounts.find(account => account.id === item.destinationAccountId)?.name ?? ''
    return [item.title, categoryName, sourceName, destinationName, item.note ?? '']
      .some(value => value.toLocaleLowerCase('tr-TR').includes(query))
  })
}

export function recentTransactions(transactions: FinancialTransaction[], limit = 5): FinancialTransaction[] {
  if (!Number.isSafeInteger(limit) || limit < 0) throw new RangeError('Recent transaction limit must be a non-negative safe integer.')
  return transactions.slice(0, limit)
}
