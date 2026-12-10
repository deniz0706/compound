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
  obligations: FinancialObligation[]
): CurrencyPosition[] {
  const activePending = obligations.filter(item => item.status === 'pending' && item.deleted_at === null)
  for (const obligation of activePending) validateObligation(obligation)
  const currencies = new Set([...balances.map(item => item.currency), ...activePending.map(item => item.amount.currency)])
  return [...currencies].map(currency => {
    const balanceMinorUnits = safeSum(
      balances.filter(item => item.currency === currency).map(item => item.minorUnits),
      `${currency} balances`
    )
    const reservedMinorUnits = safeSum(
      activePending.filter(item => item.amount.currency === currency).map(item => item.amount.minorUnits),
      `${currency} obligations`
    )
    const spendableMinorUnits = balanceMinorUnits - reservedMinorUnits
    if (!Number.isSafeInteger(spendableMinorUnits)) throw new RangeError(`${currency} spendable balance exceeds the safe integer range.`)
    return { currency, balanceMinorUnits, reservedMinorUnits, spendableMinorUnits }
  }).sort((a, b) => a.currency.localeCompare(b.currency))
}
