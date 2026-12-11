import { useMemo } from 'react'
import type { FinancialAccount } from '../../domain/account'
import { calculateAccountBalance } from '../../domain/account'
import { getRecognizedTransactionAmountMinorUnits, type FinancialTransaction } from '../../domain/transaction'
import type { ExchangeRate } from '../../domain/exchange-rate'
import type { FinancialObligation } from '../../domain/obligation'
import type { FinancialDebt } from '../../domain/debt'
import type { AssetHolding, AssetValuation } from '../../domain/asset'
import type { RecurringTransaction } from '../../domain/recurring-transaction'
import { calculateNetWorthHistory, calculateSavingsRate } from '../../domain/analytics'
import { calculateConsolidatedNetWorth } from '../../domain/consolidated-net-worth'
import { calculateRecurringSoftReservations, calculateSpendableByCurrency } from '../../domain/obligation'
import { forecastRecurringOccurrences } from '../../domain/recurring-transaction'
import { createMoney } from '../../domain/money'
import { localDateString, localMonthKey } from '../../domain/date'
import { buildCashflowForecast, calculateDailySpendable } from '../../domain/financial-planning'

export function useDashboardMetrics(
  accounts: FinancialAccount[],
  transactions: FinancialTransaction[],
  exchangeRates: ExchangeRate[],
  obligations: FinancialObligation[],
  recurringItems: RecurringTransaction[],
  debts: FinancialDebt[] = [],
  assetHoldings: AssetHolding[] = [],
  assetValuations: AssetValuation[] = []
) {
  const todayKey = localDateString()
  return useMemo(() => {
    const activeAccounts = accounts.filter(account => account.deleted_at === null && account.archivedAt == null)
    const consolidatedNetWorth = calculateConsolidatedNetWorth(activeAccounts, transactions, exchangeRates, 'TRY', new Date(), debts, assetHoldings, assetValuations)
    const netWorth = consolidatedNetWorth.netWorthMinorUnits
    const totalCardDebt = activeAccounts
      .filter(account => account.type === 'credit' && account.openingBalance.currency === 'TRY')
      .reduce((sum, account) => sum + calculateAccountBalance(account, transactions), 0)
    const reserveThrough = new Date()
    reserveThrough.setDate(reserveThrough.getDate() + 30)
    const reserveThroughKey = localDateString(reserveThrough)
    const reserveOccurrences = forecastRecurringOccurrences(recurringItems, todayKey, reserveThroughKey)
    const recurringReservations = calculateRecurringSoftReservations(reserveOccurrences, obligations, accounts, todayKey, reserveThroughKey)
    const spendablePositions = calculateSpendableByCurrency(
      activeAccounts.filter(account => account.type !== 'credit').map(account => ({
        currency: account.openingBalance.currency,
        minorUnits: calculateAccountBalance(account, transactions)
      })),
      obligations,
      recurringReservations
    )
    const tryPosition = spendablePositions.find(position => position.currency === 'TRY')
    const monthPrefix = localMonthKey()
    const monthTransactions = transactions.filter(transaction =>
      localMonthKey(new Date(transaction.occurredAt)) === monthPrefix && transaction.amount.currency === 'TRY'
    )
    const monthIncome = monthTransactions
      .filter(item => item.kind === 'income' && accounts.find(account => account.id === item.accountId)?.type !== 'credit')
      .reduce((sum, item) => sum + getRecognizedTransactionAmountMinorUnits(item), 0)
    const monthExpense = monthTransactions
      .filter(item => item.kind === 'expense')
      .reduce((sum, item) => sum + getRecognizedTransactionAmountMinorUnits(item), 0)
    const monthSavingsRate = calculateSavingsRate(
      createMoney(monthIncome, 'TRY'),
      monthTransactions.filter(item => item.kind === 'expense').map(item => createMoney(getRecognizedTransactionAmountMinorUnits(item), 'TRY'))
    )
    const netWorthHistory = calculateNetWorthHistory(activeAccounts, transactions, 'TRY', new Date(), 6, exchangeRates, debts, assetHoldings, assetValuations)
    const forecastStart = new Date()
    const forecastEnd = new Date(forecastStart)
    forecastEnd.setDate(forecastEnd.getDate() + 90)
    const forecastRows = forecastRecurringOccurrences(recurringItems, localDateString(forecastStart), localDateString(forecastEnd))
    const cashflowForecast = buildCashflowForecast({ accounts: activeAccounts, transactions, recurring: recurringItems, obligations, referenceDate: forecastStart, days: 90 })
    const nextIncome = cashflowForecast.flatMap(item => item.events.filter(event => event.kind === 'income' && event.currency === 'TRY' && event.date >= todayKey)).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
    const dailySpendable = tryPosition ? calculateDailySpendable(tryPosition.spendableMinorUnits, forecastStart, nextIncome?.date ?? null) : null
    const forecastTotals = ['TRY', 'USD', 'EUR'].map(currency => ({
      currency,
      income: forecastRows.filter(row => row.kind === 'income' && row.amount.currency === currency).reduce((sum, row) => sum + row.amount.minorUnits, 0),
      expense: forecastRows.filter(row => row.kind === 'expense' && row.amount.currency === currency).reduce((sum, row) => sum + row.amount.minorUnits, 0)
    })).filter(row => row.income > 0 || row.expense > 0)

    return {
      consolidatedNetWorth,
      netWorth,
      totalCardDebt,
      spendablePositions,
      tryPosition,
      monthPrefix,
      monthTransactions,
      monthIncome,
      monthExpense,
      monthSavingsRate,
      netWorthHistory,
      forecastRows,
      forecastTotals,
      cashflowForecast,
      nextIncome,
      dailySpendable
    }
  }, [accounts, transactions, exchangeRates, obligations, recurringItems, debts, assetHoldings, assetValuations, todayKey])
}
