import type { Money } from './money'
import type { ExchangeRate } from './exchange-rate'
import { convertMoney } from './exchange-rate'
import { findApplicableRate } from './consolidated-net-worth'
import { createMoney } from './money'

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

import { calculateAccountBalance, type FinancialAccount } from './account'
import type { FinancialTransaction } from './transaction'
import { validateDebt, type FinancialDebt } from './debt'
import { calculateAssetValuationValue, validateAssetHolding, validateAssetValuation, type AssetHolding, type AssetValuation } from './asset'

export interface NetWorthHistoryPoint {
  month: string
  assetsMinorUnits: number
  liabilitiesMinorUnits: number
  netWorthMinorUnits: number
  missingCurrencies: string[]
  missingAssets: string[]
  complete: boolean
}

/** Historical net worth in one currency, using account opening balances and movements known by each month end. */
export function calculateNetWorthHistory(
  accounts: FinancialAccount[],
  transactions: FinancialTransaction[],
  currency: Money['currency'],
  referenceDate = new Date(),
  monthCount = 6,
  exchangeRates: ExchangeRate[] = [],
  debts: FinancialDebt[] = [],
  assetHoldings: AssetHolding[] = [],
  assetValuations: AssetValuation[] = []
): NetWorthHistoryPoint[] {
  if (!Number.isInteger(monthCount) || monthCount < 1 || monthCount > 60) {
    throw new RangeError('Net-worth history must cover between 1 and 60 months.')
  }
  const history: NetWorthHistoryPoint[] = []
  for (let offset = monthCount - 1; offset >= 0; offset--) {
    const monthDate = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - offset, 1, 12)
    const month = monthDate.getFullYear() + '-' + String(monthDate.getMonth() + 1).padStart(2, '0')
    const monthEnd = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0, 12)
    const cutoffDate = offset === 0 ? referenceDate : monthEnd
    const cutoff = cutoffDate.getFullYear() + '-' + String(cutoffDate.getMonth() + 1).padStart(2, '0') + '-' + String(cutoffDate.getDate()).padStart(2, '0')
    const visibleTransactions = transactions.filter(item => item.deleted_at === null && item.occurredAt.slice(0, 10) <= cutoff)
    let assetsMinorUnits = 0
    let liabilitiesMinorUnits = 0
    const missing = new Set<string>()
    const missingAssets = new Set<string>()
    const cutoffInstant = new Date(cutoffDate.getFullYear(), cutoffDate.getMonth(), cutoffDate.getDate(), 23, 59, 59, 999)
    for (const account of accounts) {
      if (account.deleted_at !== null || account.created_at.slice(0, 10) > cutoff) continue
      const nativeBalance = calculateAccountBalance(account, visibleTransactions)
      let balance = nativeBalance
      if (account.openingBalance.currency !== currency) {
        const rate = findApplicableRate(exchangeRates, account.openingBalance.currency, currency, cutoffInstant)
        if (!rate) {
          missing.add(account.openingBalance.currency)
          continue
        }
        balance = convertMoney(createMoney(nativeBalance, account.openingBalance.currency), rate).minorUnits
      }
      if (account.type === 'credit') liabilitiesMinorUnits += balance
      else assetsMinorUnits += balance
      if (!Number.isSafeInteger(assetsMinorUnits) || !Number.isSafeInteger(liabilitiesMinorUnits)) {
        throw new RangeError('Net-worth history exceeds the safe integer range.')
      }
    }
    for (const debt of debts) {
      validateDebt(debt)
      if (debt.openedOn > cutoff || (debt.deleted_at !== null && debt.deleted_at.slice(0, 10) <= cutoff)) continue
      const principalPaid = debt.repayments.filter(item => item.paidOn <= cutoff).reduce((sum, item) => sum + item.principalMinorUnits, 0)
      const outstanding = debt.principal.minorUnits - principalPaid
      if (outstanding <= 0) continue
      let converted = outstanding
      if (debt.principal.currency !== currency) {
        const rate = findApplicableRate(exchangeRates, debt.principal.currency, currency, cutoffInstant)
        if (!rate) { missing.add(debt.principal.currency); continue }
        converted = convertMoney(createMoney(outstanding, debt.principal.currency), rate).minorUnits
      }
      if (debt.direction === 'payable') liabilitiesMinorUnits += converted
      else assetsMinorUnits += converted
      if (!Number.isSafeInteger(assetsMinorUnits) || !Number.isSafeInteger(liabilitiesMinorUnits)) throw new RangeError('Net-worth history exceeds the safe integer range.')
    }
    for (const holding of assetHoldings) {
      if (holding.deleted_at !== null && holding.deleted_at.slice(0, 10) <= cutoff) continue
      if (holding.created_at.slice(0, 10) > cutoff) continue
      validateAssetHolding(holding)
      const valuation = assetValuations
        .filter(item => item.deleted_at === null && item.holdingId === holding.id && item.effectiveAt.slice(0, 10) <= cutoff)
        .sort((a, b) => b.effectiveAt.localeCompare(a.effectiveAt) || b.updated_at.localeCompare(a.updated_at))[0]
      if (!valuation) { missingAssets.add(holding.instrumentCode); continue }
      validateAssetValuation(valuation)
      const value = calculateAssetValuationValue(valuation)
      let converted = value.minorUnits
      if (value.currency !== currency) {
        const rate = findApplicableRate(exchangeRates, value.currency, currency, cutoffInstant)
        if (!rate) { missing.add(value.currency); continue }
        converted = convertMoney(value, rate).minorUnits
      }
      assetsMinorUnits += converted
      if (!Number.isSafeInteger(assetsMinorUnits)) throw new RangeError('Net-worth history exceeds the safe integer range.')
    }
    const netWorthMinorUnits = assetsMinorUnits - liabilitiesMinorUnits
    if (!Number.isSafeInteger(netWorthMinorUnits)) throw new RangeError('Net worth exceeds the safe integer range.')
    history.push({ month, assetsMinorUnits, liabilitiesMinorUnits, netWorthMinorUnits, missingCurrencies: [...missing].sort(), missingAssets: [...missingAssets].sort(), complete: missing.size === 0 && missingAssets.size === 0 })
  }
  return history
}
