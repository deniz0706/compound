import type { Money } from './money'
import type { RecordMetadata } from './record'
import type { FinancialAccount } from './account'
import type { RecurringForecastOccurrence } from './recurring-transaction'

export type ObligationStatus = 'pending' | 'paid' | 'cancelled'

export type PaymentCommitmentOrigin =
  | { kind: 'manual' }
  | { kind: 'card-statement'; statementId: string }
  | { kind: 'installment'; purchaseTransactionId: string; installmentIndex: number }
  | { kind: 'debt'; debtId: string }
  | { kind: 'recurring'; templateId: string; dueOn: string }

export interface PaymentSettlement {
  transactionId: string
  amount: Money
  paidAt: string
}

/** Canonical dated payment expectation; legacy records without origin remain manual obligations. */
export interface PaymentCommitment extends RecordMetadata {
  title: string
  amount: Money
  dueOn: string
  accountId: string | null
  status: ObligationStatus
  note: string | null
  /** Absent on legacy records; interpreted as a user-created manual commitment. */
  origin?: PaymentCommitmentOrigin
  /** IndexedDB-unique identity of the source occurrence; absent only on pre-v16 records. */
  sourceKey?: string
  /** Actual ledger transfers allocated to this commitment. */
  settlements?: PaymentSettlement[]
  /** Explicit manual confirmation, kept distinct from transaction-backed settlement. */
  manualSettledAt?: string | null
}

export type FinancialObligation = PaymentCommitment

function isValidIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  const date = match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : null
  return Boolean(match && date && date.getUTCFullYear() === Number(match[1]) &&
    date.getUTCMonth() + 1 === Number(match[2]) && date.getUTCDate() === Number(match[3]))
}

/** Stable identity for an originating scheduled event; manual legacy records key off their record ID. */
export function getPaymentCommitmentSourceKey(commitment: PaymentCommitment): string {
  const origin = commitment.origin ?? { kind: 'manual' as const }
  switch (origin.kind) {
    case 'manual': return 'manual:' + commitment.id
    case 'card-statement': return 'card-statement:' + origin.statementId
    case 'installment': return 'installment:' + origin.purchaseTransactionId + ':' + origin.installmentIndex
    case 'debt': return 'debt:' + origin.debtId
    case 'recurring': return 'recurring:' + origin.templateId + ':' + origin.dueOn
    default: throw new TypeError('Unsupported payment commitment origin.')
  }
}

export function normalizePaymentCommitment(commitment: PaymentCommitment): PaymentCommitment {
  const normalized = { ...commitment, origin: commitment.origin ?? { kind: 'manual' as const } }
  const sourceKey = getPaymentCommitmentSourceKey(normalized)
  if (commitment.sourceKey && commitment.sourceKey !== sourceKey) {
    throw new TypeError('Payment commitment source key does not match its origin.')
  }
  return {
    ...normalized,
    sourceKey,
    manualSettledAt: commitment.manualSettledAt ?? (normalized.origin.kind === 'manual' && commitment.status === 'paid' ? commitment.updated_at : null)
  }
}

export function getPaymentCommitmentSettledMinorUnits(commitment: PaymentCommitment): number {
  return (commitment.settlements ?? []).reduce((sum, settlement) => sum + settlement.amount.minorUnits, 0)
}

export function getPaymentCommitmentStatus(commitment: PaymentCommitment): ObligationStatus {
  if (commitment.status === 'cancelled') return 'cancelled'
  if (commitment.manualSettledAt || commitment.status === 'paid') return 'paid'
  return getPaymentCommitmentSettledMinorUnits(commitment) >= commitment.amount.minorUnits ? 'paid' : 'pending'
}

export function validateObligation(obligation: FinancialObligation): void {
  if (!obligation.title.trim()) throw new TypeError('Obligation title is required.')
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(obligation.dueOn)
  const date = match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : null
  if (!match || !date || date.getUTCFullYear() !== Number(match[1]) || date.getUTCMonth() + 1 !== Number(match[2]) || date.getUTCDate() !== Number(match[3])) {
    throw new TypeError('Obligation due date must be a valid ISO calendar date.')
  }
  if (!Number.isSafeInteger(obligation.amount.minorUnits) || obligation.amount.minorUnits <= 0) {
    throw new RangeError('Obligation amount must be a positive safe integer.')
  }
  if (!['pending', 'paid', 'cancelled'].includes(obligation.status)) throw new TypeError('Invalid obligation status.')
  const origin = obligation.origin
  if (obligation.sourceKey !== undefined && obligation.sourceKey !== getPaymentCommitmentSourceKey(obligation)) {
    throw new TypeError('Payment commitment source key does not match its origin.')
  }
  if (origin) {
    switch (origin.kind) {
      case 'manual': break
      case 'card-statement':
        if (!origin.statementId.trim()) throw new TypeError('Card statement origin requires a statement ID.')
        break
      case 'installment':
        if (!origin.purchaseTransactionId.trim() || !Number.isInteger(origin.installmentIndex) || origin.installmentIndex < 0) {
          throw new TypeError('Installment origin requires a purchase ID and non-negative index.')
        }
        break
      case 'debt':
        if (!origin.debtId.trim()) throw new TypeError('Debt origin requires a debt ID.')
        break
      case 'recurring':
        if (!origin.templateId.trim() || !isValidIsoDate(origin.dueOn)) throw new TypeError('Recurring origin requires a template ID and valid occurrence date.')
        break
      default: throw new TypeError('Invalid payment commitment origin.')
    }
  }
  if (obligation.manualSettledAt !== undefined && obligation.manualSettledAt !== null &&
      !Number.isFinite(Date.parse(obligation.manualSettledAt))) {
    throw new TypeError('Manual settlement timestamp is invalid.')
  }
  if (obligation.manualSettledAt && obligation.status !== 'paid') throw new TypeError('A manually confirmed commitment must be marked paid.')
  if (obligation.settlements !== undefined && !Array.isArray(obligation.settlements)) {
    throw new TypeError('Payment settlements must be a list.')
  }
  const transactionIds = new Set<string>()
  let settled = 0
  for (const settlement of obligation.settlements ?? []) {
    if (!settlement.transactionId?.trim() || transactionIds.has(settlement.transactionId)) {
      throw new TypeError('A payment commitment cannot reference the same transaction twice.')
    }
    transactionIds.add(settlement.transactionId)
    if (!Number.isSafeInteger(settlement.amount.minorUnits) || settlement.amount.minorUnits <= 0 ||
        settlement.amount.currency !== obligation.amount.currency || !Number.isFinite(Date.parse(settlement.paidAt))) {
      throw new TypeError('Payment settlement amount, currency or timestamp is invalid.')
    }
    settled += settlement.amount.minorUnits
    if (!Number.isSafeInteger(settled)) throw new RangeError('Payment settlement total exceeds the safe integer range.')
  }
  if (settled > obligation.amount.minorUnits) throw new RangeError('Payment settlements cannot exceed the commitment amount.')
  if (settled === obligation.amount.minorUnits && obligation.status !== 'paid') {
    throw new TypeError('A fully settled commitment must be marked paid.')
  }
  if (settled > 0 && settled < obligation.amount.minorUnits && obligation.status === 'paid' && !obligation.manualSettledAt) {
    throw new TypeError('A partially settled commitment requires an explicit manual confirmation to be marked paid.')
  }
  if (obligation.status === 'cancelled' && (settled > 0 || obligation.manualSettledAt)) {
    throw new TypeError('A cancelled commitment cannot also be settled.')
  }
}

export interface CurrencyPosition {
  currency: Money['currency']
  balanceMinorUnits: number
  reservedMinorUnits: number
  spendableMinorUnits: number
}

function safeSum(values: number[], label: string): number {
  return values.reduce((sum, value) => {
    if (!Number.isSafeInteger(value)) throw new RangeError(`${label} must contain safe integer minor units.`)
    const next = sum + value
    if (!Number.isSafeInteger(next)) throw new RangeError(`${label} exceeds the safe integer range.`)
    return next
  }, 0)
}

/** Pending obligations reserve money in their own currency; no implicit FX conversion occurs. */
export function calculateSpendableByCurrency(
  balances: Array<{ currency: Money['currency']; minorUnits: number }>,
  obligations: FinancialObligation[],
  recurringReservations: Money[] = []
): CurrencyPosition[] {
  const activePending = obligations.filter(item => item.status === 'pending' && item.deleted_at === null)
  for (const obligation of activePending) validateObligation(obligation)
  for (const reservation of recurringReservations) if (!Number.isSafeInteger(reservation.minorUnits) || reservation.minorUnits < 0) throw new RangeError('Recurring reservation must use non-negative safe integer minor units.')
  const currencies = new Set([...balances.map(item => item.currency), ...activePending.map(item => item.amount.currency), ...recurringReservations.map(item => item.currency)])
  return [...currencies].map(currency => {
    const balanceMinorUnits = safeSum(
      balances.filter(item => item.currency === currency).map(item => item.minorUnits),
      `${currency} balances`
    )
    const reservedMinorUnits = safeSum(
      [...activePending.filter(item => item.amount.currency === currency).map(item => item.amount.minorUnits), ...recurringReservations.filter(item => item.currency === currency).map(item => item.minorUnits)],
      `${currency} obligations`
    )
    const spendableMinorUnits = balanceMinorUnits - reservedMinorUnits
    if (!Number.isSafeInteger(spendableMinorUnits)) throw new RangeError(`${currency} spendable balance exceeds the safe integer range.`)
    return { currency, balanceMinorUnits, reservedMinorUnits, spendableMinorUnits }
  }).sort((a, b) => a.currency.localeCompare(b.currency))
}

/** Creates soft reserves for upcoming recurring expenses, excluding credit-card expenses and obligations already represented separately. */
export function calculateRecurringSoftReservations(
  occurrences: RecurringForecastOccurrence[],
  obligations: FinancialObligation[],
  accounts: FinancialAccount[],
  today: string,
  throughDate: string
): Money[] {
  if (throughDate < today) throw new RangeError('Reservation end date cannot precede today.')
  const activeObligations = obligations.filter(item => item.status === 'pending' && item.deleted_at === null)
  const normalize = (value: string) => value.trim().toLocaleLowerCase('tr-TR').replace(/\\s+/g, ' ')
  const result: Money[] = []
  for (const occurrence of occurrences) {
    if (occurrence.kind !== 'expense' || occurrence.dueOn < today || occurrence.dueOn > throughDate) continue
    const account = accounts.find(item => item.id === occurrence.accountId)
    if (!account || account.type === 'credit' || account.deleted_at !== null) continue
    const alreadyReserved = activeObligations.some(item =>
      item.dueOn === occurrence.dueOn &&
      item.amount.currency === occurrence.amount.currency &&
      item.amount.minorUnits === occurrence.amount.minorUnits &&
      normalize(item.title) === normalize(occurrence.title)
    )
    if (!alreadyReserved) result.push(occurrence.amount)
  }
  return result
}
