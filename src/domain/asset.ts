import type { CurrencyCode, Money } from './money'
import { getCurrencyFractionDigits } from './money'
import type { RecordMetadata } from './record'

export type AssetKind = 'gold' | 'silver' | 'equity' | 'fund' | 'crypto' | 'other'

export const ASSET_KINDS: readonly AssetKind[] = ['gold', 'silver', 'equity', 'fund', 'crypto', 'other']

export const ASSET_KIND_LABELS: Record<AssetKind, string> = {
  gold: 'Altın',
  silver: 'Gümüş',
  equity: 'Hisse',
  fund: 'Fon',
  crypto: 'Kripto',
  other: 'Diğer'
}

/** One tracked instrument; its quantity and market value live in dated valuation snapshots. */
export interface AssetHolding extends RecordMetadata {
  name: string
  kind: AssetKind
  instrumentCode: string
  unit: string
  purity: string | null
  note: string | null
  /** Optional custody account for the instrument. The account balance remains cash; the holding is valued separately. */
  accountId?: string | null
}

/** A dated snapshot. Quantity and unit price are captured together for correct historical net worth. */
export interface AssetValuation extends RecordMetadata {
  holdingId: string
  quantityScaled: number
  /** unitPrice.minorUnits counts 10^-(currencyDigits + unitPriceExtraDigits) of the currency. */
  unitPrice: Money
  /** Extra decimal digits beyond the currency minor unit, so low-priced tokens keep their precision. Missing = 0. */
  unitPriceExtraDigits?: number
  effectiveAt: string
  sourceLabel: string | null
}

export const ASSET_QUANTITY_SCALE = 1_000_000
export const MAX_UNIT_PRICE_EXTRA_DIGITS = 8

const SILVER_CODES = ['XAG:GRAM', 'SILVER:GRAM', 'SILVER', 'GÜMÜŞ', 'GUMUS', 'GRAM GÜMÜŞ', 'GRAM GUMUS']

/** Older versions stored silver as kind "other". This resolves it without rewriting stored data. */
export function resolveAssetKind(holding: Pick<AssetHolding, 'kind' | 'instrumentCode' | 'name'>): AssetKind {
  if (holding.kind !== 'other') return holding.kind
  const code = holding.instrumentCode.trim().toUpperCase()
  const name = holding.name.trim().toUpperCase()
  return SILVER_CODES.includes(code) || SILVER_CODES.includes(name) ? 'silver' : 'other'
}

export interface GoldProduct {
  code: string
  label: string
  unit: 'gram' | 'adet'
  grams: number
  fineness: number
  purity: string
}

/** Weights are standard approximations; derived prices exclude dealer spread and workmanship. */
export const GOLD_PRODUCTS: readonly GoldProduct[] = [
  { code: 'gold:gram:24k', label: 'Gram altın · 24 ayar', unit: 'gram', grams: 1, fineness: 1, purity: '24 ayar' },
  { code: 'gold:gram:22k', label: 'Gram altın · 22 ayar', unit: 'gram', grams: 1, fineness: 0.916, purity: '22 ayar' },
  { code: 'gold:quarter:22k', label: 'Çeyrek altın', unit: 'adet', grams: 1.75, fineness: 0.916, purity: '22 ayar' },
  { code: 'gold:half:22k', label: 'Yarım altın', unit: 'adet', grams: 3.5, fineness: 0.916, purity: '22 ayar' },
  { code: 'gold:full:22k', label: 'Tam altın', unit: 'adet', grams: 7, fineness: 0.916, purity: '22 ayar' },
  { code: 'gold:republic:22k', label: 'Cumhuriyet altını', unit: 'adet', grams: 7.2, fineness: 0.916, purity: '22 ayar' }
]

export function goldProductFor(instrumentCode: string): GoldProduct | null {
  const code = instrumentCode.trim().toLowerCase()
  return GOLD_PRODUCTS.find(item => item.code === code) ?? null
}

export function validateAssetHolding(holding: AssetHolding): void {
  if (!holding.name.trim() || !holding.instrumentCode.trim() || !holding.unit.trim()) {
    throw new TypeError('Varlık adı, enstrüman kodu ve birimi zorunludur.')
  }
  if (holding.name.length > 100 || holding.instrumentCode.length > 80 || holding.unit.length > 30) {
    throw new RangeError('Varlık tanımları izin verilen uzunluğu aşıyor.')
  }
  if (!ASSET_KINDS.includes(holding.kind)) throw new TypeError('Varlık türü geçersiz.')
  if (holding.purity !== null && holding.purity.length > 30) throw new RangeError('Saflık bilgisi çok uzun.')
  if (holding.note !== null && holding.note.length > 500) throw new RangeError('Varlık notu çok uzun.')
  if (holding.accountId !== undefined && holding.accountId !== null) {
    if (typeof holding.accountId !== 'string' || !holding.accountId.trim() || holding.accountId.length > 100) {
      throw new TypeError('Varlığın bağlı hesap kimliği geçersiz.')
    }
  }
}

export function validateAssetValuation(valuation: AssetValuation): void {
  if (!valuation.holdingId.trim()) throw new TypeError('Varlık değerlemesi bir varlığa bağlanmalı.')
  if (!Number.isSafeInteger(valuation.quantityScaled) || valuation.quantityScaled <= 0) {
    throw new RangeError('Varlık miktarı sıfırdan büyük ve en fazla 6 ondalık basamakla girilmeli.')
  }
  if (!Number.isSafeInteger(valuation.unitPrice.minorUnits) || valuation.unitPrice.minorUnits < 0) {
    throw new RangeError('Birim fiyat negatif olamaz ve güvenli tam sayı olmalı.')
  }
  if (!/^[A-Z]{3}$/.test(valuation.unitPrice.currency)) throw new TypeError('Varlık fiyatının para birimi geçersiz.')
  if (valuation.unitPriceExtraDigits !== undefined &&
    (!Number.isInteger(valuation.unitPriceExtraDigits) || valuation.unitPriceExtraDigits < 0 || valuation.unitPriceExtraDigits > MAX_UNIT_PRICE_EXTRA_DIGITS)) {
    throw new RangeError('Birim fiyat hassasiyeti geçersiz.')
  }
  if (!Number.isFinite(Date.parse(valuation.effectiveAt)) || !/^\d{4}-\d{2}-\d{2}T/.test(valuation.effectiveAt)) {
    throw new TypeError('Varlık fiyatının geçerlilik tarihi geçersiz.')
  }
  if (valuation.sourceLabel !== null && valuation.sourceLabel.length > 100) throw new RangeError('Fiyat kaynağı çok uzun.')
}

/** Value = quantity × unit price, rounded to the nearest currency minor unit. */
export function calculateAssetValue(quantityScaled: number, unitPrice: Money, extraDigits = 0): Money {
  if (!Number.isSafeInteger(quantityScaled) || quantityScaled <= 0) throw new RangeError('Varlık miktarı sıfırdan büyük ve güvenli sayı aralığında olmalı.')
  if (!Number.isSafeInteger(unitPrice.minorUnits) || unitPrice.minorUnits < 0) throw new RangeError('Birim fiyat geçersiz.')
  if (!Number.isInteger(extraDigits) || extraDigits < 0 || extraDigits > MAX_UNIT_PRICE_EXTRA_DIGITS) throw new RangeError('Birim fiyat hassasiyeti geçersiz.')
  const numerator = BigInt(quantityScaled) * BigInt(unitPrice.minorUnits)
  const denominator = BigInt(ASSET_QUANTITY_SCALE) * (10n ** BigInt(extraDigits))
  const rounded = (numerator + denominator / 2n) / denominator
  if (rounded > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Varlık değeri güvenli sayı sınırını aşıyor.')
  return { minorUnits: Number(rounded), currency: unitPrice.currency }
}

export function calculateAssetValuationValue(valuation: AssetValuation): Money {
  validateAssetValuation(valuation)
  return calculateAssetValue(valuation.quantityScaled, valuation.unitPrice, valuation.unitPriceExtraDigits ?? 0)
}

export function parseAssetQuantity(input: string): number {
  const normalized = input.trim().replace(',', '.')
  if (!/^\d+(\.\d{1,6})?$/.test(normalized)) throw new TypeError('Miktarı en fazla 6 ondalık basamakla gir.')
  const [whole, fraction = ''] = normalized.split('.')
  const scaled = BigInt(whole) * BigInt(ASSET_QUANTITY_SCALE) + BigInt(fraction.padEnd(6, '0') || '0')
  if (scaled <= 0n || scaled > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Miktar sıfırdan büyük ve güvenli sayı aralığında olmalı.')
  return Number(scaled)
}

export function quantityToNumber(quantityScaled: number): number {
  return quantityScaled / ASSET_QUANTITY_SCALE
}

/**
 * Parses a unit price that may have more decimals than the currency's minor unit
 * (for example 0,00001234 USD). Accepts Turkish or international separators.
 */
export function parseUnitPriceInput(input: string, currency: CurrencyCode): { unitPrice: Money; extraDigits: number } {
  const digits = getCurrencyFractionDigits(currency)
  const raw = input.trim().replace(/\s/g, '')
  if (!raw || !/^\d[\d.,]*$/.test(raw)) throw new TypeError('Birim fiyatı geçerli bir sayı olarak gir.')
  const lastComma = raw.lastIndexOf(',')
  const lastDot = raw.lastIndexOf('.')
  let separator = -1
  if (lastComma >= 0 && lastDot >= 0) separator = Math.max(lastComma, lastDot)
  else if (lastComma >= 0) separator = lastComma
  else if (lastDot >= 0 && !/^\d{1,3}(\.\d{3})+$/.test(raw)) separator = lastDot
  let whole = raw
  let fraction = ''
  if (separator >= 0) {
    whole = raw.slice(0, separator)
    fraction = raw.slice(separator + 1)
    if (!fraction) throw new TypeError('Ondalık ayıracından sonra rakam gir.')
  }
  const integerDigits = whole.replace(/[.,]/g, '')
  if (!/^\d+$/.test(integerDigits) || (fraction && !/^\d+$/.test(fraction))) throw new TypeError('Birim fiyatı geçerli bir sayı olarak gir.')
  while (fraction.length > digits && fraction.endsWith('0')) fraction = fraction.slice(0, -1)
  const totalDigits = Math.max(digits, fraction.length)
  if (totalDigits - digits > MAX_UNIT_PRICE_EXTRA_DIGITS) throw new RangeError('Birim fiyat en fazla ' + (digits + MAX_UNIT_PRICE_EXTRA_DIGITS) + ' ondalık basamak içerebilir.')
  const minor = BigInt(integerDigits) * (10n ** BigInt(totalDigits)) + BigInt(fraction.padEnd(totalDigits, '0') || '0')
  if (minor <= 0n) throw new RangeError('Birim fiyat sıfırdan büyük olmalı.')
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Birim fiyat güvenli sayı sınırını aşıyor.')
  return { unitPrice: { minorUnits: Number(minor), currency: currency.toUpperCase() }, extraDigits: totalDigits - digits }
}

/** Display/chart helper only; ledger values keep using exact integers. */
export function unitPriceToNumber(unitPrice: Money, extraDigits = 0): number {
  return unitPrice.minorUnits / (10 ** (getCurrencyFractionDigits(unitPrice.currency) + extraDigits))
}

export function unitPriceToInput(unitPrice: Money, extraDigits = 0): string {
  const decimals = getCurrencyFractionDigits(unitPrice.currency) + extraDigits
  return unitPriceToNumber(unitPrice, extraDigits).toFixed(decimals).replace('.', ',')
}

export function formatUnitPrice(unitPrice: Money, extraDigits = 0, locale = 'tr-TR'): string {
  const digits = getCurrencyFractionDigits(unitPrice.currency)
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: unitPrice.currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits + extraDigits
  }).format(unitPriceToNumber(unitPrice, extraDigits))
}

/** True when two unit prices are numerically identical regardless of their stored precision. */
export function unitPricesEqual(left: Money, leftExtra: number, right: Money, rightExtra: number): boolean {
  if (left.currency !== right.currency) return false
  return BigInt(left.minorUnits) * (10n ** BigInt(rightExtra)) === BigInt(right.minorUnits) * (10n ** BigInt(leftExtra))
}
