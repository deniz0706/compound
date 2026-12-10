import type { Money } from './money'
import type { RecordMetadata } from './record'

export type AccountType = 'cash' | 'bank' | 'savings' | 'investment' | 'credit'

export interface FinancialAccount extends RecordMetadata {
  name: string
  type: AccountType
  openingBalance: Money
  institution: string | null
  statementClosingDay?: number | null
  paymentDueDay?: number | null
  minimumPaymentPercent?: number | null
  archivedAt?: string | null
}

export function validateAccount(account: FinancialAccount): void {
  if (!account.name.trim()) throw new TypeError('Account name is required.')
  if (account.type === 'credit') {
    for (const [label, day] of [['Statement closing day', account.statementClosingDay], ['Payment due day', account.paymentDueDay]] as const) {
      if (day !== undefined && day !== null && (!Number.isInteger(day) || day < 1 || day > 28)) throw new RangeError(`${label} must be between 1 and 28.`)
    }
    if (account.minimumPaymentPercent !== undefined && account.minimumPaymentPercent !== null && (!Number.isFinite(account.minimumPaymentPercent) || account.minimumPaymentPercent <= 0 || account.minimumPaymentPercent > 100)) throw new RangeError('Minimum payment percentage must be greater than 0 and at most 100.')
  }
  if (!Number.isSafeInteger(account.openingBalance.minorUnits)) throw new RangeError('Account opening balance must use integer minor units.')
  if (account.archivedAt !== undefined && account.archivedAt !== null && !Number.isFinite(Date.parse(account.archivedAt))) throw new TypeError('Account archive timestamp is invalid.')
}

export function getNextCardPaymentDate(paymentDueDay: number, referenceDate = new Date()): string {
  if (!Number.isInteger(paymentDueDay) || paymentDueDay < 1 || paymentDueDay > 28) throw new RangeError('Payment due day must be between 1 and 28.')
  const year = referenceDate.getFullYear(), month = referenceDate.getMonth(), day = referenceDate.getDate()
  const target = new Date(year, month + (day > paymentDueDay ? 1 : 0), paymentDueDay, 12)
  return target.getFullYear() + '-' + String(target.getMonth() + 1).padStart(2, '0') + '-' + String(target.getDate()).padStart(2, '0')
}

export function estimateMinimumCardPayment(outstandingMinorUnits: number, percentage: number | null | undefined): number | null {
  if (!Number.isSafeInteger(outstandingMinorUnits) || outstandingMinorUnits < 0) throw new RangeError('Outstanding card balance must be a non-negative safe integer.')
  if (percentage === null || percentage === undefined) return null
  if (!Number.isFinite(percentage) || percentage <= 0 || percentage > 100) throw new RangeError('Minimum payment percentage must be greater than 0 and at most 100.')
  const estimate = Math.ceil(outstandingMinorUnits * percentage / 100)
  if (!Number.isSafeInteger(estimate)) throw new RangeError('Estimated minimum payment exceeds the safe integer range.')
  return estimate
}

/** Account balances use a positive-liability convention for credit accounts. */
export function calculateAccountBalance(account: FinancialAccount, transactions: import('./transaction').FinancialTransaction[]): number {
  const result = transactions.reduce((balance, transaction) => {
    if (transaction.deleted_at !== null || transaction.amount.currency !== account.openingBalance.currency) return balance
    const amount = transaction.amount.minorUnits
    if (transaction.kind === 'transfer') {
      if (transaction.accountId === account.id) return balance + (account.type === 'credit' ? amount : -amount)
      if (transaction.destinationAccountId === account.id) return balance + (account.type === 'credit' ? -amount : amount)
      return balance
    }
    if (transaction.accountId !== account.id) return balance
    if (account.type === 'credit') return balance + (transaction.kind === 'expense' ? amount : -amount)
    return balance + (transaction.kind === 'income' ? amount : -amount)
  }, account.openingBalance.minorUnits)
  if (!Number.isSafeInteger(result)) throw new RangeError('Account balance exceeds the safe integer range.')
  return result
}