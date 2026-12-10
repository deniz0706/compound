import type { CurrencyCode } from './money'
import type { RecordMetadata } from './record'

export type CardStatementDebtKind = 'installment' | 'cash-advance' | 'fee' | 'interest' | 'other'

export interface CardStatementDebtItem {
  id: string
  title: string
  kind: CardStatementDebtKind
  amountMinorUnits: number
}

export interface ReconciledCardPayment {
  transactionId: string
  amountMinorUnits: number
  paidAt: string
}

export interface CardStatementRecord extends RecordMetadata {
  accountId: string
  currency: CurrencyCode
  closingDate: string
  paymentDueDate: string
  statementBalanceMinorUnits: number
  actualMinimumPaymentMinorUnits: number
  /** Itemized components already included in statementBalanceMinorUnits. */
  otherDebtItems?: CardStatementDebtItem[]
  payments: ReconciledCardPayment[]
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T12:00:00.000Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function validateCardStatementRecord(value: CardStatementRecord): void {
  if (!value || typeof value !== 'object') throw new TypeError('Ekstre kaydı geçersiz.')
  if (!value.id.trim() || !value.accountId.trim()) throw new TypeError('Ekstre kimliği ve hesap kimliği zorunludur.')
  if (!/^[A-Z]{3}$/.test(value.currency)) throw new TypeError('Ekstre para birimi geçersiz.')
  if (!validDate(value.closingDate) || !validDate(value.paymentDueDate) || value.paymentDueDate < value.closingDate) {
    throw new TypeError('Ekstre kesim veya son ödeme tarihi geçersiz.')
  }
  if (!Number.isSafeInteger(value.statementBalanceMinorUnits) || value.statementBalanceMinorUnits < 0) {
    throw new TypeError('Ekstre borcu sıfır veya pozitif güvenli bir tam sayı olmalıdır.')
  }
  if (!Number.isSafeInteger(value.actualMinimumPaymentMinorUnits) ||
      value.actualMinimumPaymentMinorUnits < 0 ||
      value.actualMinimumPaymentMinorUnits > value.statementBalanceMinorUnits) {
    throw new TypeError('Bankanın bildirdiği asgari ödeme, ekstre borcunu aşamaz.')
  }
  if (value.otherDebtItems !== undefined) {
    if (!Array.isArray(value.otherDebtItems)) throw new TypeError('Diğer kart borcu kalemleri geçersiz.')
    const itemIds = new Set<string>()
    let itemTotal = 0
    for (const item of value.otherDebtItems) {
      if (!item.id?.trim() || itemIds.has(item.id) || !item.title?.trim() || item.title.length > 80 ||
          !['installment', 'cash-advance', 'fee', 'interest', 'other'].includes(item.kind) ||
          !Number.isSafeInteger(item.amountMinorUnits) || item.amountMinorUnits <= 0) {
        throw new TypeError('Diğer kart borcu kalemi geçersiz.')
      }
      itemIds.add(item.id)
      itemTotal += item.amountMinorUnits
      if (!Number.isSafeInteger(itemTotal)) throw new RangeError('Diğer kart borcu toplamı güvenli sayı sınırını aşıyor.')
    }
    if (itemTotal > value.statementBalanceMinorUnits) throw new TypeError('Diğer kart borcu kalemleri ekstre borcunu aşamaz; bu kalemler ekstre toplamına dahildir.')
  }
  if (!Array.isArray(value.payments)) throw new TypeError('Ekstre ödeme listesi geçersiz.')
  const ids = new Set<string>()
  let paid = 0
  for (const payment of value.payments) {
    if (!payment.transactionId.trim() || ids.has(payment.transactionId)) throw new TypeError('Ekstrede aynı ödeme işlemi birden fazla kez kullanılamaz.')
    ids.add(payment.transactionId)
    if (!Number.isSafeInteger(payment.amountMinorUnits) || payment.amountMinorUnits <= 0 ||
        typeof payment.paidAt !== 'string' || !Number.isFinite(Date.parse(payment.paidAt))) {
      throw new TypeError('Ekstre ödeme mutabakatı geçersiz.')
    }
    paid += payment.amountMinorUnits
    if (!Number.isSafeInteger(paid)) throw new RangeError('Ekstre ödeme toplamı güvenli sayı sınırını aşıyor.')
  }
  if (paid > value.statementBalanceMinorUnits) throw new TypeError('Mutabık ödemeler ekstre borcunu aşamaz.')
  for (const key of ['created_at', 'updated_at'] as const) {
    if (typeof value[key] !== 'string' || !Number.isFinite(Date.parse(value[key]))) throw new TypeError('Ekstre kayıt zaman damgası geçersiz.')
  }
  if (value.deleted_at !== null && !Number.isFinite(Date.parse(value.deleted_at))) throw new TypeError('Ekstre silinme zaman damgası geçersiz.')
  if (value.owner_id !== null && value.owner_id !== undefined && typeof value.owner_id !== 'string') throw new TypeError('Ekstre sahip kimliği geçersiz.')
}

export function getCardStatementPaidMinorUnits(statement: CardStatementRecord): number {
  return statement.payments.reduce((sum, payment) => sum + payment.amountMinorUnits, 0)
}

export function getCardStatementRemainingMinorUnits(statement: CardStatementRecord): number {
  return Math.max(0, statement.statementBalanceMinorUnits - getCardStatementPaidMinorUnits(statement))
}

export function getCardStatementMinimumDueRemainingMinorUnits(statement: CardStatementRecord): number {
  return Math.max(0, statement.actualMinimumPaymentMinorUnits - getCardStatementPaidMinorUnits(statement))
}
