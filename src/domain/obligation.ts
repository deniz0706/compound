import type { Money } from './money'
import type { RecordMetadata } from './record'

export type ObligationStatus = 'pending' | 'paid' | 'cancelled'

export interface FinancialObligation extends RecordMetadata {
  title: string
  amount: Money
  dueOn: string
  accountId: string | null
  status: ObligationStatus
  note: string | null
}

export function validateObligation(obligation: FinancialObligation): void {
  if (!obligation.title.trim()) throw new TypeError('Obligation title is required.')
  const match = /^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(obligation.dueOn)
  const date = match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : null
  if (!match || !date || date.getUTCFullYear() !== Number(match[1]) || date.getUTCMonth() + 1 !== Number(match[2]) || date.getUTCDate() !== Number(match[3])) {
    throw new TypeError('Obligation due date must be a valid ISO calendar date.')
  }
  if (!Number.isSafeInteger(obligation.amount.minorUnits) || obligation.amount.minorUnits <= 0) {
    throw new RangeError('Obligation amount must be a positive safe integer.')
  }
  if (!['pending', 'paid', 'cancelled'].includes(obligation.status)) throw new TypeError('Invalid obligation status.')
}

export interface CurrencyPosition {
  currency: Money['currency']
  balanceMinorUnits: number
  reservedMinorUnits: number
  spendableMinorUnits: number
}

/** Pending obligations reserve money in their own currency; no implicit FX conversion occurs. */
export function calculateSpendableByCurrency(
  balances: Array<{ currency: Money['currency']; minorUnits: number }>,
  obligations: FinancialObligation[]
): CurrencyPosition[] {
  const currencies = new Set([...balances.map(item => item.currency), ...obligations.filter(item => item.status === 'pending' && item.deleted_at === null).map(item => item.amount.currency)])
  return [...currencies].map(currency => {
    const balanceMinorUnits = balances.filter(item => item.currency === currency).reduce((sum, item) => sum + item.minorUnits, 0)
    const reservedMinorUnits = obligations.filter(item => item.status === 'pending' && item.deleted_at === null && item.amount.currency === currency).reduce((sum, item) => sum + item.amount.minorUnits, 0)
    return { currency, balanceMinorUnits, reservedMinorUnits, spendableMinorUnits: balanceMinorUnits - reservedMinorUnits }
  }).sort((a, b) => a.currency.localeCompare(b.currency))
}
