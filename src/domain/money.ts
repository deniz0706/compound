export type CurrencyCode = 'TRY' | 'USD' | 'EUR' | (string & {})

export interface Money {
  /** Integer amount in the currency's minor unit. TRY 12.50 = 1250. */
  minorUnits: number
  currency: CurrencyCode
}

export function getCurrencyFractionDigits(currency: CurrencyCode): number {
  try {
    const digits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits
    if (digits === undefined) throw new TypeError('Currency precision is unavailable.')
    return digits
  } catch {
    throw new TypeError('Unsupported ISO 4217 currency code.')
  }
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
  const digits = getCurrencyFractionDigits(value.currency)
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: value.currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  }).format(value.minorUnits / (10 ** digits))
}

/** Parses Turkish-style or international decimal input into exact minor units. */
export function parseMoneyInput(input: string, currency: CurrencyCode): Money {
  const fractionDigits = getCurrencyFractionDigits(currency)
  const value = input.trim().replace(/\\s/g, '')
  if (!value || !/^\\d[\\d.,]*$/.test(value)) {
    throw new TypeError('Tutarı geçerli bir sayı olarak gir.')
  }

  const hasComma = value.includes(',')
  const hasDot = value.includes('.')
  let decimalSeparator: ',' | '.' | null = null

  if (hasComma && hasDot) {
    decimalSeparator = value.lastIndexOf(',') > value.lastIndexOf('.') ? ',' : '.'
  } else if (hasComma) {
    decimalSeparator = ','
  } else if (hasDot) {
    const trailingDigits = value.length - value.lastIndexOf('.') - 1
    decimalSeparator = trailingDigits === 3 && fractionDigits < 3 ? null : '.'
  }

  let wholePart = value
  let fractionalPart = ''
  if (decimalSeparator) {
    const separatorIndex = value.lastIndexOf(decimalSeparator)
    wholePart = value.slice(0, separatorIndex)
    fractionalPart = value.slice(separatorIndex + 1)
    if (!fractionalPart) throw new TypeError('Ondalık ayıracından sonra rakam gir.')
  }

  const integerDigits = wholePart.replace(/[.,]/g, '')
  if (!/^\\d+$/.test(integerDigits) || (fractionalPart && !/^\\d+$/.test(fractionalPart))) {
    throw new TypeError('Tutarı geçerli bir sayı olarak gir.')
  }
  if (fractionalPart.length > fractionDigits) {
    throw new RangeError(`Bu para birimi en fazla ${fractionDigits} ondalık basamak destekliyor.`)
  }

  const scale = 10n ** BigInt(fractionDigits)
  const whole = BigInt(integerDigits)
  const fraction = BigInt((fractionalPart || '').padEnd(fractionDigits, '0') || '0')
  const minorUnits = whole * scale + fraction
  if (minorUnits > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError('Tutar güvenli sayı sınırını aşıyor.')
  }
  return createMoney(Number(minorUnits), currency)
}
