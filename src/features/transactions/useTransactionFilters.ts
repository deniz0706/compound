import { useMemo } from 'react'
import type { FinancialAccount } from '../../domain/account'
import type { FinancialCategory } from '../../domain/category'
import type { FinancialTransaction } from '../../domain/transaction'
import { filterTransactions, recentTransactions, type TransactionFilterOptions } from '../../domain/transaction-filters'

export function useTransactionFilters(
  transactions: FinancialTransaction[],
  accounts: FinancialAccount[],
  categories: FinancialCategory[],
  options: TransactionFilterOptions
) {
  const filteredTransactions = useMemo(
    () => filterTransactions(transactions, accounts, categories, options),
    [transactions, accounts, categories, options.search, options.kind, options.accountId, options.fromDate, options.toDate, options.minimumMinorUnits, options.maximumMinorUnits, options.amountCurrency]
  )
  const recent = useMemo(() => recentTransactions(transactions), [transactions])
  return { filteredTransactions, recent }
}
