import type { Money } from './money'
import type { RecordMetadata } from './record'

export type AssetKind = 'gold' | 'equity' | 'fund' | 'crypto' | 'other'

/** One manually tracked instrument; its quantity and market value live in dated valuation snapshots. */
export interface AssetHolding extends RecordMetadata {
  name: string
  kind: AssetKind
  instrumentCode: string
  unit: string
  purity: string | null
  note: string | null
}

/** A dated snapshot. Quantity and unit price are captured together for correct historical net worth. */
export interface AssetValuation extends RecordMetadata {
  holdingId: string
  quantityScaled: number
  unitPrice: Money
  effectiveAt: string
  sourceLabel: string | null
}

export const ASSET_QUANTITY_SCALE = 1_000_000

export function validateAssetHolding(holding: AssetHolding): void {
  if (!holding.name.trim() || !holding.instrumentCode.trim() || !holding.unit.trim()) {
    throw new TypeError('Varlık adı, enstrüman kodu ve birimi zorunludur.')
  }
  if (holding.name.length > 100 || holding.instrumentCode.length > 80 || holding.unit.length > 30) {
    throw new RangeError('Varlık tanımları izin verilen uzunluğu aşıyor.')
  }
  if (!['gold', 'equity', 'fund', 'crypto', 'other'].includes(holding.kind)) throw new TypeError('Varlık türü geçersiz.')
  if (holding.purity !== null && holding.purity.length > 30) throw new RangeError('Saflık bilgisi çok uzun.')
  if (holding.note !== null && holding.note.length > 500) throw new RangeError('Varlık notu çok uzun.')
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
  if (!Number.isFinite(Date.parse(valuation.effectiveAt)) || !/^\d{4}-\d{2}-\d{2}T/.test(valuation.effectiveAt)) {
    throw new TypeError('Varlık fiyatının geçerlilik tarihi geçersiz.')
  }
  if (valuation.sourceLabel !== null && valuation.sourceLabel.length > 100) throw new RangeError('Fiyat kaynağı çok uzun.')
}

/** Value = quantity × unit price, rounded to the nearest currency minor unit. */
export function calculateAssetValue(quantityScaled: number, unitPrice: Money): Money {
  if (!Number.isSafeInteger(quantityScaled) || quantityScaled <= 0) throw new RangeError('Varlık miktarı sıfırdan büyük ve güvenli sayı aralığında olmalı.')
  if (!Number.isSafeInteger(unitPrice.minorUnits) || unitPrice.minorUnits < 0) throw new RangeError('Birim fiyat geçersiz.')
  const numerator = BigInt(quantityScaled) * BigInt(unitPrice.minorUnits)
  const rounded = (numerator + BigInt(ASSET_QUANTITY_SCALE) / 2n) / BigInt(ASSET_QUANTITY_SCALE)
  if (rounded > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Varlık değeri güvenli sayı sınırını aşıyor.')
  return { minorUnits: Number(rounded), currency: unitPrice.currency }
}

export function calculateAssetValuationValue(valuation: AssetValuation): Money {
  validateAssetValuation(valuation)
  return calculateAssetValue(valuation.quantityScaled, valuation.unitPrice)
}

export function parseAssetQuantity(input: string): number {
  const normalized = input.trim().replace(',', '.')
  if (!/^\d+(\.\d{1,6})?$/.test(normalized)) throw new TypeError('Miktarı en fazla 6 ondalık basamakla gir.')
  const [whole, fraction = ''] = normalized.split('.')
  const scaled = BigInt(whole) * BigInt(ASSET_QUANTITY_SCALE) + BigInt(fraction.padEnd(6, '0') || '0')
  if (scaled <= 0n || scaled > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Miktar sıfırdan büyük ve güvenli sayı aralığında olmalı.')
  return Number(scaled)
}
