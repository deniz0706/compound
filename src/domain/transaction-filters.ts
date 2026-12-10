import type { FinancialAccount } from './account'
import type { FinancialCategory } from './category'
import type { FinancialTransaction, TransactionKind } from './transaction'

export interface TransactionFilterOptions {
  search: string
  kind: 'all' | TransactionKind
  accountId: string
  fromDate?: string
  toDate?: string
  minimumMinorUnits?: number | null
  maximumMinorUnits?: number | null
  amountCurrency?: string
}

export function filterTransactions(
  transactions: FinancialTransaction[],
  accounts: FinancialAccount[],
  categories: FinancialCategory[],
  options: TransactionFilterOptions
): FinancialTransaction[] {
  const query = options.search.trim().toLocaleLowerCase('tr-TR')
  return transactions.filter(item => {
    const date = item.occurredAt.slice(0, 10)
    if (options.fromDate && date < options.fromDate) return false
    if (options.toDate && date > options.toDate) return false
    if ((options.minimumMinorUnits != null || options.maximumMinorUnits != null) && options.amountCurrency && item.amount.currency !== options.amountCurrency) return false
    if (options.minimumMinorUnits != null && item.amount.minorUnits < options.minimumMinorUnits) return false
    if (options.maximumMinorUnits != null && item.amount.minorUnits > options.maximumMinorUnits) return false
    if (options.kind !== 'all' && item.kind !== options.kind) return false
    if (options.accountId !== 'all' && item.accountId !== options.accountId && item.destinationAccountId !== options.accountId) return false
    if (!query) return true
    const categoryName = categories.find(category => category.id === item.categoryId)?.name ?? ''
    const sourceName = accounts.find(account => account.id === item.accountId)?.name ?? ''
    const destinationName = accounts.find(account => account.id === item.destinationAccountId)?.name ?? ''
    const splitCategoryNames = (item.splits ?? []).map(split => categories.find(category => category.id === split.categoryId)?.name ?? '')
    return [item.title, categoryName, ...splitCategoryNames, sourceName, destinationName, item.note ?? '', ...(item.tags ?? [])]
      .some(value => value.toLocaleLowerCase('tr-TR').includes(query))
  })
}

export function recentTransactions(transactions: FinancialTransaction[], limit = 5): FinancialTransaction[] {
  if (!Number.isSafeInteger(limit) || limit < 0) throw new RangeError('Recent transaction limit must be a non-negative safe integer.')
  return transactions.slice(0, limit)
}

export interface PageResult<T>{items:T[];page:number;pageSize:number;totalItems:number;totalPages:number}
export function paginate<T>(items:T[],page:number,pageSize=50):PageResult<T>{
 if(!Number.isSafeInteger(page)||page<1)throw new RangeError('Page must be a positive integer.')
 if(!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>500)throw new RangeError('Page size must be between 1 and 500.')
 const totalPages=Math.max(1,Math.ceil(items.length/pageSize))
 const safePage=Math.min(page,totalPages)
 return {items:items.slice((safePage-1)*pageSize,safePage*pageSize),page:safePage,pageSize,totalItems:items.length,totalPages}
}
