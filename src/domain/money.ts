export type CurrencyCode = 'TRY' | 'USD' | 'EUR' | (string & {})

export interface Money {
  /** Integer amount in the currency's minor unit. TRY 12.50 = 1250. */
  minorUnits: number
  currency: CurrencyCode
}

const fractionDigits: Record<string, number> = {
  TRY: 2,
  USD: 2,
  EUR: 2,
  JPY: 0,
  KWD: 3
}

export function createMoney(minorUnits: number, currency: CurrencyCode): Money {
  if (!Number.isSafeInteger(minorUnits)) {
    throw new RangeError('Money must use a safe integer minor-unit amount.')
  }
  if (!currency || currency.length !== 3) {
    throw new TypeError('Currency must be a three-letter ISO 4217 code.')
  }
  return { minorUnits, currency: currency.toUpperCase() }
}

export function addMoney(left: Money, right: Money): Money {
  if (left.currency !== right.currency) {
    throw new TypeError('Cannot add different currencies without conversion.')
  }
  return createMoney(left.minorUnits + right.minorUnits, left.currency)
}

export function formatMoney(value: Money, locale = 'tr-TR'): string {
  const digits = fractionDigits[value.currency] ?? 2
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: value.currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  }).format(value.minorUnits / (10 ** digits))
}