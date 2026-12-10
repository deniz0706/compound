import type { FinancialAccount } from './account'
import { localDateString } from './date'
import { calculateAccountBalance } from './account'
import type { FinancialTransaction } from './transaction'

export interface CardStatementPeriod {
  closingDate: string
  previousClosingDate: string
  paymentDueDate: string
}

function isoDate(year: number, monthIndex: number, day: number): string {
  const date = new Date(Date.UTC(year, monthIndex, day, 12))
  return localDateString(date, 'UTC')
}

function monthDay(year: number, monthIndex: number, day: number): string {
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
  return isoDate(year, monthIndex, Math.min(day, lastDay))
}

function parseIsoDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new TypeError('Date must use YYYY-MM-DD.')
  const date = new Date(value + 'T12:00:00.000Z')
  if (!Number.isFinite(date.getTime()) || localDateString(date, 'UTC') !== value) throw new TypeError('Date must be a valid calendar date.')
  return date
}

function shiftMonth(date: Date, offset: number): { year: number; month: number } {
  const shifted = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1, 12))
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() }
}

/** Returns the most recently closed statement period at the reference date. */
export function getLatestClosedCardStatementPeriod(
  closingDay: number,
  paymentDueDay: number,
  referenceDate = new Date()
): CardStatementPeriod | null {
  if (!Number.isInteger(closingDay) || closingDay < 1 || closingDay > 28) throw new RangeError('Statement closing day must be between 1 and 28.')
  if (!Number.isInteger(paymentDueDay) || paymentDueDay < 1 || paymentDueDay > 28) throw new RangeError('Payment due day must be between 1 and 28.')
  if (!Number.isFinite(referenceDate.getTime())) throw new TypeError('Reference date is invalid.')

  const [referenceYear, referenceMonth] = localDateString(referenceDate).split('-').map(Number)
  const today = localDateString(referenceDate)
  const currentMonthClose = monthDay(referenceYear, referenceMonth - 1, closingDay)
  const closeMonth = today >= currentMonthClose
    ? { year: referenceYear, month: referenceMonth - 1 }
    : shiftMonth(new Date(Date.UTC(referenceYear, referenceMonth - 1, 1, 12)), -1)
  const closingDate = monthDay(closeMonth.year, closeMonth.month, closingDay)
  const previous = shiftMonth(new Date(closingDate + 'T12:00:00.000Z'), -1)
  const previousClosingDate = monthDay(previous.year, previous.month, closingDay)
  const due = shiftMonth(new Date(closingDate + 'T12:00:00.000Z'), 1)
  const paymentDueDate = monthDay(due.year, due.month, paymentDueDay)
  return { closingDate, previousClosingDate, paymentDueDate }
}

/** Calculates the card liability at the statement close, including its opening balance and all posted movements through that date. */
export function calculateCardStatementBalance(
  account: FinancialAccount,
  transactions: FinancialTransaction[],
  closingDate: string
): number {
  if (account.type !== 'credit') throw new TypeError('A card statement requires a credit account.')
  parseIsoDate(closingDate)
  const atClose = transactions.filter(transaction => {
    if (transaction.deleted_at !== null) return false
    const occurredDate = localDateString(new Date(transaction.occurredAt))
    parseIsoDate(occurredDate)
    return occurredDate <= closingDate
  })
  return calculateAccountBalance(account, atClose)
}

export interface CardStatementSummary extends CardStatementPeriod {
  accountId: string
  currency: FinancialAccount['openingBalance']['currency']
  statementBalanceMinorUnits: number
  minimumPaymentMinorUnits: number | null
}

export function buildLatestCardStatement(
  account: FinancialAccount,
  transactions: FinancialTransaction[],
  referenceDate = new Date()
): CardStatementSummary | null {
  if (account.type !== 'credit') throw new TypeError('A card statement requires a credit account.')
  if (account.statementClosingDay == null || account.paymentDueDay == null) return null
  const period = getLatestClosedCardStatementPeriod(account.statementClosingDay, account.paymentDueDay, referenceDate)
  if (!period) return null
  const statementBalanceMinorUnits = calculateCardStatementBalance(account, transactions, period.closingDate)
  const minimumPaymentMinorUnits = account.minimumPaymentPercent == null
    ? null
    : Math.ceil(Math.max(0, statementBalanceMinorUnits) * account.minimumPaymentPercent / 100)
  if (minimumPaymentMinorUnits !== null && !Number.isSafeInteger(minimumPaymentMinorUnits)) throw new RangeError('Minimum payment exceeds the safe integer range.')
  return {
    accountId: account.id,
    currency: account.openingBalance.currency,
    ...period,
    statementBalanceMinorUnits,
    minimumPaymentMinorUnits
  }
}

/** Builds the latest closed statement and prior cycles from the ledger.
 * Each period is recalculated from opening balance plus movements through its
 * own closing date, so a repayment affects later statements only once.
 */
export function buildCardStatementHistory(
  account: FinancialAccount,
  transactions: FinancialTransaction[],
  count = 6,
  referenceDate = new Date()
): CardStatementSummary[] {
  if (account.type !== 'credit') throw new TypeError('A card statement requires a credit account.')
  if (!Number.isInteger(count) || count < 1 || count > 24) throw new RangeError('Statement history count must be between 1 and 24.')
  if (account.statementClosingDay == null || account.paymentDueDay == null) return []
  const latest = getLatestClosedCardStatementPeriod(account.statementClosingDay, account.paymentDueDay, referenceDate)
  if (!latest) return []
  const createdOn = localDateString(new Date(account.created_at))

  return Array.from({ length: count }, (_, index) => {
    const close = shiftMonth(new Date(latest.closingDate + 'T12:00:00.000Z'), -index)
    const previous = shiftMonth(new Date(latest.closingDate + 'T12:00:00.000Z'), -index - 1)
    const due = shiftMonth(new Date(latest.closingDate + 'T12:00:00.000Z'), -index + 1)
    const closingDate = monthDay(close.year, close.month, account.statementClosingDay!)
    const previousClosingDate = monthDay(previous.year, previous.month, account.statementClosingDay!)
    const paymentDueDate = monthDay(due.year, due.month, account.paymentDueDay!)
    if (closingDate < createdOn) return null
    const statementBalanceMinorUnits = calculateCardStatementBalance(account, transactions, closingDate)
    const minimumPaymentMinorUnits = account.minimumPaymentPercent == null
      ? null
      : Math.ceil(Math.max(0, statementBalanceMinorUnits) * account.minimumPaymentPercent / 100)
    if (minimumPaymentMinorUnits !== null && !Number.isSafeInteger(minimumPaymentMinorUnits)) throw new RangeError('Minimum payment exceeds the safe integer range.')
    return {
      accountId: account.id,
      currency: account.openingBalance.currency,
      closingDate,
      previousClosingDate,
      paymentDueDate,
      statementBalanceMinorUnits,
      minimumPaymentMinorUnits
    }
  }).filter((item): item is CardStatementSummary => item !== null)
}
