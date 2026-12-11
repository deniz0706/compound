import { calculateAccountBalance, type FinancialAccount } from './account'
import type { ExchangeRate } from './exchange-rate'
import { convertMoney } from './exchange-rate'
import type { FinancialTransaction } from './transaction'
import { validateDebt, type FinancialDebt } from './debt'
import { createMoney, type CurrencyCode } from './money'
import { calculateAssetValuationValue, validateAssetHolding, validateAssetValuation, type AssetHolding, type AssetValuation } from './asset'

export interface ConsolidatedNetWorth {
  currency: CurrencyCode
  assetsMinorUnits: number
  liabilitiesMinorUnits: number
  netWorthMinorUnits: number
  missingCurrencies: string[]
  staleCurrencies: string[]
  missingAssets: string[]
  staleAssets: string[]
  complete: boolean
}

/** Uses only rates effective at or before the requested instant. Direct and inverse pairs are supported. */
export function findApplicableRate(
  rates: ExchangeRate[],
  fromCurrency: string,
  toCurrency: string,
  at: Date
): ExchangeRate | undefined {
  if (fromCurrency === toCurrency) return undefined
  const cutoff = at.toISOString()
  return rates
    .filter(rate => rate.deleted_at === null && rate.effectiveAt <= cutoff &&
      ((rate.baseCurrency === fromCurrency && rate.quoteCurrency === toCurrency) ||
       (rate.baseCurrency === toCurrency && rate.quoteCurrency === fromCurrency)))
    .sort((a, b) => b.effectiveAt.localeCompare(a.effectiveAt) || (a.source === b.source ? 0 : a.source === 'manual' ? -1 : 1))[0]
}

/** Consolidates all active accounts; missing FX rates are reported rather than guessed. */
export function calculateConsolidatedNetWorth(
  accounts: FinancialAccount[],
  transactions: FinancialTransaction[],
  rates: ExchangeRate[],
  reportingCurrency: CurrencyCode = 'TRY',
  at = new Date(),
  debts: FinancialDebt[] = [],
  assetHoldings: AssetHolding[] = [],
  assetValuations: AssetValuation[] = []
): ConsolidatedNetWorth {
  let assetsMinorUnits = 0
  let liabilitiesMinorUnits = 0
  const missing = new Set<string>()
  const stale = new Set<string>()
  const missingAssets = new Set<string>()
  const staleAssets = new Set<string>()
  for (const account of accounts) {
    if (account.deleted_at !== null || account.created_at > at.toISOString()) continue
    const nativeBalance = calculateAccountBalance(account, transactions.filter(item => item.occurredAt <= at.toISOString()))
    let converted = nativeBalance
    if (account.openingBalance.currency !== reportingCurrency) {
      const rate = findApplicableRate(rates, account.openingBalance.currency, reportingCurrency, at)
      if (!rate) {
        missing.add(account.openingBalance.currency)
        continue
      }
      const rateAgeMs = at.getTime() - Date.parse(rate.effectiveAt)
      if (rateAgeMs > 5 * 24 * 60 * 60 * 1000) stale.add(account.openingBalance.currency)
      converted = convertMoney(createMoney(nativeBalance, account.openingBalance.currency), rate).minorUnits
    }
    if (account.type === 'credit') liabilitiesMinorUnits += converted
    else assetsMinorUnits += converted
    if (!Number.isSafeInteger(assetsMinorUnits) || !Number.isSafeInteger(liabilitiesMinorUnits)) {
      throw new RangeError('Consolidated net worth exceeds the safe integer range.')
    }
  }
  const cutoffDate = at.toISOString().slice(0, 10)
  for (const debt of debts) {
    validateDebt(debt)
    if (debt.openedOn > cutoffDate || (debt.deleted_at !== null && debt.deleted_at <= at.toISOString())) continue
    const principalPaid = debt.repayments.filter(item => item.paidOn <= cutoffDate).reduce((sum, item) => sum + item.principalMinorUnits, 0)
    const outstanding = debt.principal.minorUnits - principalPaid
    if (outstanding <= 0) continue
    let converted = outstanding
    if (debt.principal.currency !== reportingCurrency) {
      const rate = findApplicableRate(rates, debt.principal.currency, reportingCurrency, at)
      if (!rate) { missing.add(debt.principal.currency); continue }
      if (at.getTime() - Date.parse(rate.effectiveAt) > 5 * 24 * 60 * 60 * 1000) stale.add(debt.principal.currency)
      converted = convertMoney(createMoney(outstanding, debt.principal.currency), rate).minorUnits
    }
    if (debt.direction === 'payable') liabilitiesMinorUnits += converted
    else assetsMinorUnits += converted
    if (!Number.isSafeInteger(assetsMinorUnits) || !Number.isSafeInteger(liabilitiesMinorUnits)) throw new RangeError('Consolidated net worth exceeds the safe integer range.')
  }
  const activeAssetHoldings = assetHoldings.filter(holding => holding.deleted_at === null && holding.created_at <= at.toISOString())
  for (const holding of activeAssetHoldings) {
    validateAssetHolding(holding)
    const valuation = assetValuations
      .filter(item => item.deleted_at === null && item.holdingId === holding.id && item.effectiveAt <= at.toISOString())
      .sort((a, b) => b.effectiveAt.localeCompare(a.effectiveAt) || b.updated_at.localeCompare(a.updated_at))[0]
    if (!valuation) { missingAssets.add(holding.instrumentCode); continue }
    validateAssetValuation(valuation)
    const value = calculateAssetValuationValue(valuation)
    if (at.getTime() - Date.parse(valuation.effectiveAt) > 5 * 24 * 60 * 60 * 1000) staleAssets.add(holding.instrumentCode)
    let converted = value.minorUnits
    if (value.currency !== reportingCurrency) {
      const rate = findApplicableRate(rates, value.currency, reportingCurrency, at)
      if (!rate) { missing.add(value.currency); continue }
      if (at.getTime() - Date.parse(rate.effectiveAt) > 5 * 24 * 60 * 60 * 1000) stale.add(value.currency)
      converted = convertMoney(value, rate).minorUnits
    }
    assetsMinorUnits += converted
    if (!Number.isSafeInteger(assetsMinorUnits)) throw new RangeError('Consolidated net worth exceeds the safe integer range.')
  }
  const netWorthMinorUnits = assetsMinorUnits - liabilitiesMinorUnits
  if (!Number.isSafeInteger(netWorthMinorUnits)) throw new RangeError('Consolidated net worth exceeds the safe integer range.')
  return { currency: reportingCurrency, assetsMinorUnits, liabilitiesMinorUnits, netWorthMinorUnits, missingCurrencies: [...missing].sort(), staleCurrencies: [...stale].sort(), missingAssets: [...missingAssets].sort(), staleAssets: [...staleAssets].sort(), complete: missing.size === 0 && missingAssets.size === 0 }
}
