import { findApplicableRate } from './consolidated-net-worth'
import { convertMoney, type ExchangeRate } from './exchange-rate'
import { createMoney, getCurrencyFractionDigits, type CurrencyCode, type Money } from './money'

export const ASSET_DISPLAY_CURRENCIES: CurrencyCode[] = ['TRY', 'USD', 'EUR', 'GBP', 'CHF', 'JPY']

/** Converts a saved holding value only when an explicit applicable FX quote exists. */
export function convertAssetDisplayValue(
  value: Money | null,
  targetCurrency: CurrencyCode,
  rates: ExchangeRate[],
  at = new Date()
): Money | null {
  if (!value) return null
  if (value.currency === targetCurrency) return value
  const rate = findApplicableRate(rates, value.currency, targetCurrency, at)
  if (!rate) return null
  try { return convertMoney(value, rate) } catch { return null }
}

/** Converts a TRY chart point (major units) with the currently applicable FX quote. */
export function convertAssetChartValue(
  valueTry: number,
  targetCurrency: CurrencyCode,
  rates: ExchangeRate[],
  at = new Date()
): number | null {
  if (targetCurrency === 'TRY') return valueTry
  const rate = findApplicableRate(rates, 'TRY', targetCurrency, at)
  if (!rate) return null
  try {
    const converted = convertMoney(createMoney(Math.round(valueTry * 100), 'TRY'), rate)
    return converted.minorUnits / (10 ** getCurrencyFractionDigits(targetCurrency))
  } catch { return null }
}

export function sumAssetDisplayValues(values: Array<Money | null>): Money | null {
  const present = values.filter((value): value is Money => value !== null)
  if (!present.length) return null
  const currency = present[0].currency
  if (present.some(value => value.currency !== currency)) throw new TypeError('Cannot sum mixed display currencies.')
  const total = present.reduce((sum, value) => sum + value.minorUnits, 0)
  if (!Number.isSafeInteger(total)) throw new RangeError('Asset display total exceeds the safe integer range.')
  return createMoney(total, currency)
}
