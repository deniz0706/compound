import type { Money } from './money'
import { validateTransaction, type FinancialTransaction } from './transaction'
import { calculateAssetValue, MAX_UNIT_PRICE_EXTRA_DIGITS } from './asset'

export type AssetTradeSide = 'buy' | 'sell'

export interface AssetTradeInput {
  side: AssetTradeSide
  holdingId: string
  quantityScaled: number
  executionUnitPrice: Money
  unitPriceExtraDigits?: number
  fees: Money
  occurredAt: string
}

export interface AssetTradeAmounts {
  gross: Money
  fees: Money
  settlement: Money
}

/**
 * Calculates the exact cash settlement for a trade.
 * Principal and fees remain separate so the ledger can exclude principal from
 * income/expense analytics while recording fees as ordinary expenses.
 */
export function calculateAssetTradeAmounts(input: AssetTradeInput): AssetTradeAmounts {
  validateAssetTradeInput(input)
  const gross = calculateAssetValue(
    input.quantityScaled,
    input.executionUnitPrice,
    input.unitPriceExtraDigits ?? 0
  )
  const feeMinorUnits = input.fees.minorUnits
  const settlementMinorUnits = input.side === 'buy'
    ? gross.minorUnits + feeMinorUnits
    : gross.minorUnits - feeMinorUnits

  if (!Number.isSafeInteger(settlementMinorUnits) || settlementMinorUnits <= 0) {
    throw new RangeError('İşlem masraflardan sonra pozitif bir nakit hareketi oluşturmalı.')
  }

  return {
    gross,
    fees: { minorUnits: feeMinorUnits, currency: gross.currency },
    settlement: { minorUnits: settlementMinorUnits, currency: gross.currency }
  }
}

export function validateAssetTradeInput(input: AssetTradeInput): void {
  if (input.side !== 'buy' && input.side !== 'sell') throw new TypeError('Varlık işlem yönü alış veya satış olmalı.')
  if (typeof input.holdingId !== 'string' || !input.holdingId.trim()) throw new TypeError('Varlık işlemi bir varlığa bağlanmalı.')
  if (!Number.isSafeInteger(input.quantityScaled) || input.quantityScaled <= 0 || input.quantityScaled > Number.MAX_SAFE_INTEGER) {
    throw new RangeError('İşlem miktarı sıfırdan büyük ve güvenli tam sayı olmalı.')
  }
  if (!Number.isSafeInteger(input.executionUnitPrice.minorUnits) || input.executionUnitPrice.minorUnits <= 0 ||
      !/^[A-Z]{3}$/.test(input.executionUnitPrice.currency)) {
    throw new TypeError('İşlem birim fiyatı geçersiz.')
  }
  if (input.unitPriceExtraDigits !== undefined &&
      (!Number.isInteger(input.unitPriceExtraDigits) || input.unitPriceExtraDigits < 0 || input.unitPriceExtraDigits > MAX_UNIT_PRICE_EXTRA_DIGITS)) {
    throw new RangeError('İşlem fiyat hassasiyeti geçersiz.')
  }
  if (!Number.isSafeInteger(input.fees.minorUnits) || input.fees.minorUnits < 0 ||
      input.fees.currency !== input.executionUnitPrice.currency) {
    throw new TypeError('İşlem masrafı negatif olamaz ve fiyatla aynı para biriminde olmalı.')
  }
  if (typeof input.occurredAt !== 'string' || !Number.isFinite(Date.parse(input.occurredAt))) {
    throw new TypeError('İşlem tarihi geçersiz.')
  }
}


/** Validates the complete ledger representation of one trade before persistence. */
export function validateAssetTradeLedgerPair(
  principal: FinancialTransaction,
  fee?: FinancialTransaction
): void {
  const allocation = principal.assetTradeAllocation
  if (!allocation || allocation.role !== 'principal') throw new TypeError('Varlık işlemi anapara hareketi gerekli.')
  validateTransaction(principal)
  const expectedKind = allocation.side === 'buy' ? 'expense' : 'income'
  if (principal.kind !== expectedKind || principal.deleted_at !== null) throw new TypeError('Varlık işlemi anapara yönü veya durumu geçersiz.')
  if (allocation.feeMinorUnits === 0) {
    if (fee) throw new TypeError('Masrafsız varlık işleminde masraf satırı bulunamaz.')
    return
  }
  if (!fee) throw new TypeError('Masraf tutarı için ayrı gider hareketi gerekli.')
  if (fee.id === principal.id) throw new TypeError('Anapara ve masraf hareketleri farklı kayıt kimlikleri kullanmalı.')
  validateTransaction(fee)
  const other = fee.assetTradeAllocation
  if (!other || other.role !== 'fee' || fee.deleted_at !== null ||
      other.tradeId !== allocation.tradeId || other.holdingId !== allocation.holdingId ||
      other.side !== allocation.side || other.quantityScaled !== allocation.quantityScaled ||
      other.grossMinorUnits !== allocation.grossMinorUnits || other.feeMinorUnits !== allocation.feeMinorUnits ||
      fee.kind !== 'expense' || fee.accountId !== principal.accountId ||
      fee.amount.currency !== principal.amount.currency || fee.occurredAt !== principal.occurredAt ||
      fee.amount.minorUnits !== allocation.feeMinorUnits) {
    throw new TypeError('Varlık işlem anapara ve masraf hareketleri birbiriyle eşleşmiyor.')
  }
}


/**
 * Validates the complete active ledger representation of every trade in a dataset.
 * This is used at import/audit boundaries where individual rows may have been
 * separated from the atomic local write by a damaged backup or remote conflict.
 */
export function validateAssetTradeLedger(transactions: FinancialTransaction[]): void {
  const groups = new Map<string, FinancialTransaction[]>()
  for (const transaction of transactions) {
    if (transaction.deleted_at !== null || !transaction.assetTradeAllocation) continue
    const tradeId = transaction.assetTradeAllocation.tradeId
    const group = groups.get(tradeId) ?? []
    group.push(transaction)
    groups.set(tradeId, group)
  }

  for (const [tradeId, group] of groups) {
    const principals = group.filter(item => item.assetTradeAllocation?.role === 'principal')
    const fees = group.filter(item => item.assetTradeAllocation?.role === 'fee')
    if (principals.length !== 1 || fees.length > 1) {
      throw new TypeError('Varlık işlemi ' + tradeId + ' için tek bir anapara ve en fazla bir masraf satırı bulunmalı.')
    }
    validateAssetTradeLedgerPair(principals[0], fees[0])
  }
}
