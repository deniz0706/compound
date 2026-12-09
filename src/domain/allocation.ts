import type { Money } from './money'
import type { RecordMetadata } from './record'

export interface AllocationRule extends RecordMetadata {
  currency: Money['currency']
  spendingBasisPoints: number
  emergencyBasisPoints: number
  investmentBasisPoints: number
}

export interface AllocationResult {
  income: Money
  obligationsReserved: Money
  distributable: Money
  spending: Money
  emergency: Money
  investment: Money
  obligationShortfall: Money
}

export function validateAllocationRule(rule: AllocationRule): void {
  if (!rule.currency || rule.currency.length !== 3) throw new TypeError('Allocation currency must be a three-letter code.')
  const values = [rule.spendingBasisPoints, rule.emergencyBasisPoints, rule.investmentBasisPoints]
  if (values.some(value => !Number.isInteger(value) || value < 0 || value > 10000)) throw new RangeError('Allocation percentages must be whole basis points from 0 to 10000.')
  if (values.reduce((sum, value) => sum + value, 0) !== 10000) throw new RangeError('Allocation percentages must add up to 100%.')
}

/** Reserves due obligations first, then allocates the remainder. All inputs must share one currency. */
export function calculateIncomeAllocation(income: Money, obligations: Money[], rule: Pick<AllocationRule, 'spendingBasisPoints' | 'emergencyBasisPoints' | 'investmentBasisPoints'>): AllocationResult {
  const percentages = [rule.spendingBasisPoints, rule.emergencyBasisPoints, rule.investmentBasisPoints]
  if (percentages.some(value => !Number.isInteger(value) || value < 0 || value > 10000) || percentages.reduce((sum, value) => sum + value, 0) !== 10000) throw new RangeError('Allocation percentages must add up to 100%.')
  if (!Number.isSafeInteger(income.minorUnits) || income.minorUnits < 0) throw new RangeError('Income must be a non-negative safe integer.')
  const reserved = obligations.reduce((sum, item) => {
    if (item.currency !== income.currency) throw new TypeError('Obligations must use the income currency.')
    if (!Number.isSafeInteger(item.minorUnits) || item.minorUnits < 0) throw new RangeError('Obligation amounts must be non-negative safe integers.')
    const next = sum + item.minorUnits
    if (!Number.isSafeInteger(next)) throw new RangeError('Obligation total exceeds the safe integer range.')
    return next
  }, 0)
  const obligationsReserved = Math.min(income.minorUnits, reserved)
  const distributable = income.minorUnits - obligationsReserved
  const total = BigInt(distributable)
  const spending = Number(total * BigInt(rule.spendingBasisPoints) / 10000n)
  const emergency = Number(total * BigInt(rule.emergencyBasisPoints) / 10000n)
  const investment = distributable - spending - emergency
  return {
    income,
    obligationsReserved: { minorUnits: obligationsReserved, currency: income.currency },
    distributable: { minorUnits: distributable, currency: income.currency },
    spending: { minorUnits: spending, currency: income.currency },
    emergency: { minorUnits: emergency, currency: income.currency },
    investment: { minorUnits: investment, currency: income.currency },
    obligationShortfall: { minorUnits: reserved - obligationsReserved, currency: income.currency }
  }
}
