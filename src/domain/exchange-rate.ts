import type { Money } from './money'
import { createMoney, getCurrencyFractionDigits } from './money'
import type { RecordMetadata } from './record'

/** Quote units per one base unit, stored as an integer scaled by 1e8. */
export interface ExchangeRate extends RecordMetadata {
  baseCurrency: string
  quoteCurrency: string
  rateScaled: number
  effectiveAt: string
  source: 'manual' | 'provider'
  sourceLabel: string | null
}

export const EXCHANGE_RATE_SCALE = 100_000_000

export function validateExchangeRate(rate: ExchangeRate): void {
  if (!/^[A-Z]{3}$/.test(rate.baseCurrency) || !/^[A-Z]{3}$/.test(rate.quoteCurrency)) {
    throw new TypeError('Exchange-rate currencies must be uppercase ISO currency codes.')
  }
  if (rate.baseCurrency === rate.quoteCurrency) throw new TypeError('Base and quote currencies must be different.')
  if (!Number.isSafeInteger(rate.rateScaled) || rate.rateScaled <= 0) {
    throw new RangeError('Exchange rate must be a positive safe integer scaled by 1e8.')
  }
  if (!/^\d{4}-\d{2}-\d{2}T/.test(rate.effectiveAt) || !Number.isFinite(Date.parse(rate.effectiveAt))) {
    throw new TypeError('Exchange rate must have a valid effective timestamp.')
  }
  if (rate.source !== 'manual' && rate.source !== 'provider') throw new TypeError('Unsupported exchange-rate source.')
}

/** Convert using the exact rate snapshot supplied by the caller; rounds half away from zero to the target currency's minor unit. */
export function convertMoney(amount: Money, rate: ExchangeRate): Money {
  validateExchangeRate(rate)
  if (!Number.isSafeInteger(amount.minorUnits)) throw new RangeError('Amount must use safe integer minor units.')
  const baseDigits = getCurrencyFractionDigits(rate.baseCurrency)
  const quoteDigits = getCurrencyFractionDigits(rate.quoteCurrency)
  let numerator: bigint
  let denominator: bigint
  let targetCurrency: string
  if (amount.currency === rate.baseCurrency) {
    numerator = BigInt(amount.minorUnits) * BigInt(rate.rateScaled) * (10n ** BigInt(quoteDigits))
    denominator = BigInt(EXCHANGE_RATE_SCALE) * (10n ** BigInt(baseDigits))
    targetCurrency = rate.quoteCurrency
  } else if (amount.currency === rate.quoteCurrency) {
    numerator = BigInt(amount.minorUnits) * BigInt(EXCHANGE_RATE_SCALE) * (10n ** BigInt(baseDigits))
    denominator = BigInt(rate.rateScaled) * (10n ** BigInt(quoteDigits))
    targetCurrency = rate.baseCurrency
  } else {
    throw new TypeError('Amount currency must match either currency in the exchange-rate pair.')
  }
  const rounded = numerator >= 0n
    ? (numerator + denominator / 2n) / denominator
    : -((-numerator + denominator / 2n) / denominator)
  if (rounded > BigInt(Number.MAX_SAFE_INTEGER) || rounded < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new RangeError('Converted amount exceeds the safe integer range.')
  }
  return createMoney(Number(rounded), targetCurrency)
}

export function parseExchangeRateInput(input: string): number {
  const normalized = input.trim().replace(',', '.')
  if (!/^\d+(\.\d{1,8})?$/.test(normalized)) throw new TypeError('Kur değerini en fazla 8 ondalık basamakla gir.')
  const [whole, fraction = ''] = normalized.split('.')
  const scaled = BigInt(whole) * BigInt(EXCHANGE_RATE_SCALE) + BigInt(fraction.padEnd(8, '0') || '0')
  if (scaled <= 0n || scaled > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Kur pozitif ve güvenli sayı aralığında olmalı.')
  return Number(scaled)
}
