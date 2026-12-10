import { calculateAccountBalance, type FinancialAccount } from './account'
import type { ExchangeRate } from './exchange-rate'
import { convertMoney } from './exchange-rate'
import type { FinancialTransaction } from './transaction'
import { createMoney, type CurrencyCode } from './money'

export interface ConsolidatedNetWorth {
  currency: CurrencyCode
  assetsMinorUnits: number
  liabilitiesMinorUnits: number
  netWorthMinorUnits: number
  missingCurrencies: string[]
  staleCurrencies: string[]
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
  at = new Date()
): ConsolidatedNetWorth {
  let assetsMinorUnits = 0
  let liabilitiesMinorUnits = 0
  const missing = new Set<string>()
  const stale = new Set<string>()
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
  const netWorthMinorUnits = assetsMinorUnits - liabilitiesMinorUnits
  if (!Number.isSafeInteger(netWorthMinorUnits)) throw new RangeError('Consolidated net worth exceeds the safe integer range.')
  return { currency: reportingCurrency, assetsMinorUnits, liabilitiesMinorUnits, netWorthMinorUnits, missingCurrencies: [...missing].sort(), staleCurrencies: [...stale].sort(), complete: missing.size === 0 }
}
