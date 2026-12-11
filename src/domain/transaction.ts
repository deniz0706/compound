import type { Money } from './money'
import type { RecordMetadata } from './record'
import { validateInstallmentPlan, type InstallmentPlan } from './installment-plan'

export type TransactionKind = 'income' | 'expense' | 'transfer'

export interface TransactionSplit { categoryId: string | null; amountMinorUnits: number; note?: string | null }

export interface DebtTransactionAllocation {
  debtId: string
  stage: 'origination' | 'repayment'
  direction: 'payable' | 'receivable'
  principalMinorUnits: number
  interestMinorUnits: number
  feeMinorUnits: number
}

export interface AssetTradeTransactionAllocation {
  tradeId: string
  holdingId: string
  side: 'buy' | 'sell'
  role: 'principal' | 'fee'
  quantityScaled: number
  grossMinorUnits: number
  feeMinorUnits: number
}

export interface FinancialTransaction extends RecordMetadata {
  kind: TransactionKind
  amount: Money
  title: string
  categoryId: string | null
  accountId: string
  destinationAccountId: string | null
  occurredAt: string
  note: string | null
  installmentPlan?: InstallmentPlan
  recurringTemplateId?: string
  recurringOccurrenceDate?: string
  /** Local import batch reference; enables a single-step rollback of an imported statement. */
  importBatchId?: string
  importHash?: string
  tags?: string[]
  splits?: TransactionSplit[]
  /** Separates debt principal (balance-sheet movement) from recognized interest/fees. */
  debtAllocation?: DebtTransactionAllocation
  /** Links the cash principal or separately recognized fee row of an asset trade. */
  assetTradeAllocation?: AssetTradeTransactionAllocation
}

export function validateTransaction(transaction: FinancialTransaction): void {
  if (!transaction.title.trim()) throw new TypeError('Transaction title is required.')
  if (!transaction.accountId) throw new TypeError('An account is required.')
  if (transaction.kind === 'transfer' && !transaction.destinationAccountId) {
    throw new TypeError('A destination account is required for transfers.')
  }
  if (transaction.kind === 'transfer' && transaction.destinationAccountId === transaction.accountId) {
    throw new TypeError('A transfer must use two different accounts.')
  }
  if (transaction.kind !== 'transfer' && transaction.destinationAccountId) {
    throw new TypeError('Only transfers can have a destination account.')
  }
  if (!Number.isSafeInteger(transaction.amount.minorUnits) || transaction.amount.minorUnits <= 0) throw new RangeError('Transaction amount must be positive.')
  if (transaction.kind !== 'expense' && transaction.installmentPlan) throw new TypeError('Only expense transactions can have installment plans.')
  if (transaction.installmentPlan) validateInstallmentPlan(transaction.installmentPlan, transaction.amount.minorUnits)
  if (Boolean(transaction.recurringTemplateId) !== Boolean(transaction.recurringOccurrenceDate)) throw new TypeError('Recurring references must be provided together.')
  if (transaction.recurringTemplateId && (!/^\d{4}-\d{2}-\d{2}$/.test(transaction.recurringOccurrenceDate!))) throw new TypeError('Invalid recurring transaction occurrence.')
  if (transaction.importBatchId !== undefined && !transaction.importBatchId.trim()) throw new TypeError('Import batch ID cannot be empty.')
  if (transaction.importHash !== undefined && !transaction.importHash.trim()) throw new TypeError('Import hash cannot be empty.')
  if (transaction.tags && (transaction.tags.length > 20 || transaction.tags.some(tag => !tag.trim() || tag.length > 30))) throw new TypeError('Transaction tags must contain up to 20 non-empty labels of at most 30 characters.')
  if (transaction.debtAllocation) {
    const allocation = transaction.debtAllocation
    if (transaction.kind === 'transfer' || typeof allocation.debtId !== 'string' || !allocation.debtId.trim() || !['payable', 'receivable'].includes(allocation.direction)) throw new TypeError('Debt allocation requires an income or expense transaction and a debt ID.')
    const expectedKind = allocation.stage === 'origination'
      ? allocation.direction === 'payable' ? 'income' : 'expense'
      : allocation.direction === 'payable' ? 'expense' : 'income'
    if (!['origination', 'repayment'].includes(allocation.stage) || transaction.kind !== expectedKind) throw new TypeError('Debt allocation stage and direction must match the transaction kind.')
    for (const value of [allocation.principalMinorUnits, allocation.interestMinorUnits, allocation.feeMinorUnits]) {
      if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Debt allocation components must be non-negative safe integers.')
    }
    const allocated = allocation.principalMinorUnits + allocation.interestMinorUnits + allocation.feeMinorUnits
    if (!Number.isSafeInteger(allocated) || allocated !== transaction.amount.minorUnits) throw new RangeError('Debt allocation components must equal the transaction amount.')
    if (transaction.splits) throw new TypeError('Debt allocation transactions cannot also use category splits.')
  }
  if (transaction.assetTradeAllocation) {
    const trade = transaction.assetTradeAllocation
    if (transaction.kind === 'transfer' || transaction.debtAllocation || transaction.installmentPlan ||
        transaction.recurringTemplateId || transaction.importBatchId || transaction.splits) {
      throw new TypeError('Varlık işlemi bağlantılı hareketler transfer, borç, taksit, tekrar, içe aktarma veya kategori bölme içeremez.')
    }
    if (typeof trade.tradeId !== 'string' || !trade.tradeId.trim() ||
        typeof trade.holdingId !== 'string' || !trade.holdingId.trim() ||
        !['buy', 'sell'].includes(trade.side) || !['principal', 'fee'].includes(trade.role)) {
      throw new TypeError('Varlık işlem bağlantısı geçersiz.')
    }
    for (const value of [trade.quantityScaled, trade.grossMinorUnits, trade.feeMinorUnits]) {
      if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Varlık işlem tutarları pozitif güvenli tam sayı olmalı.')
    }
    if (trade.quantityScaled <= 0 || trade.grossMinorUnits <= 0) throw new RangeError('Varlık işlem miktarı ve anapara pozitif olmalı.')
    if (trade.role === 'principal') {
      const expectedKind = trade.side === 'buy' ? 'expense' : 'income'
      if (transaction.kind !== expectedKind || transaction.amount.minorUnits !== trade.grossMinorUnits ||
          transaction.amount.currency !== transaction.amount.currency || transaction.categoryId !== null) {
        throw new TypeError('Varlık işlem anaparası yön, tutar ve kategori kurallarına uymuyor.')
      }
    } else if (transaction.kind !== 'expense' || trade.feeMinorUnits <= 0 ||
        transaction.amount.minorUnits !== trade.feeMinorUnits || transaction.categoryId !== null) {
      throw new TypeError('Varlık işlem masrafı ayrı ve pozitif bir gider olmalı.')
    }
  }
  if (transaction.splits) {
    if (transaction.kind === 'transfer' || transaction.splits.length < 2 || transaction.splits.length > 20) throw new TypeError('Only income or expense transactions can have 2 to 20 splits.')
    let splitTotal = 0
    for (const split of transaction.splits) {
      if (!Number.isSafeInteger(split.amountMinorUnits) || split.amountMinorUnits <= 0) throw new RangeError('Split amounts must be positive integer minor units.')
      splitTotal += split.amountMinorUnits
      if (!Number.isSafeInteger(splitTotal)) throw new RangeError('Split total exceeds the safe integer range.')
    }
    if (splitTotal !== transaction.amount.minorUnits) throw new RangeError('Split amounts must equal the transaction amount.')
  }
  if (Boolean(transaction.importBatchId) !== Boolean(transaction.importHash)) throw new TypeError('Import batch and hash must be provided together.')
}

/** Amount recognized as income/expense. Principal changes the balance sheet, not profit or spending. */
export function getRecognizedTransactionAmountMinorUnits(transaction: FinancialTransaction): number {
  if (transaction.deleted_at !== null) return 0
  if (transaction.assetTradeAllocation?.role === 'principal') return 0
  if (!transaction.debtAllocation) return transaction.amount.minorUnits
  if (transaction.debtAllocation.stage === 'origination') return 0
  const recognized = transaction.debtAllocation.interestMinorUnits + transaction.debtAllocation.feeMinorUnits
  if (!Number.isSafeInteger(recognized)) throw new RangeError('Recognized debt movement exceeds the safe integer range.')
  return recognized
}
