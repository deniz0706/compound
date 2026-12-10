import type { Money } from './money'
import type { RecordMetadata } from './record'
import { validateInstallmentPlan, type InstallmentPlan } from './installment-plan'

export type TransactionKind = 'income' | 'expense' | 'transfer'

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
  if (transaction.recurringTemplateId && (!/^\\d{4}-\\d{2}-\\d{2}$/.test(transaction.recurringOccurrenceDate!))) throw new TypeError('Invalid recurring transaction occurrence.')
  if (transaction.importBatchId !== undefined && !transaction.importBatchId.trim()) throw new TypeError('Import batch ID cannot be empty.')
  if (transaction.importHash !== undefined && !transaction.importHash.trim()) throw new TypeError('Import hash cannot be empty.')
  if (Boolean(transaction.importBatchId) !== Boolean(transaction.importHash)) throw new TypeError('Import batch and hash must be provided together.')
}