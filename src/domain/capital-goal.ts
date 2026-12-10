import type { FinancialAccount } from './account'
import type { Money } from './money'
import type { RecordMetadata } from './record'
import { localDateString, localMonthKey } from './date'

export type CapitalGoalKind = 'emergency' | 'investment'
export interface CapitalGoal extends RecordMetadata {
  name: string
  kind: CapitalGoalKind
  target: Money
  accountId: string
  targetDate: string | null
}

export function validateCapitalGoal(goal: CapitalGoal, accounts?: FinancialAccount[]): void {
  if (!goal.name.trim()) throw new TypeError('Goal name is required.')
  if (goal.kind !== 'emergency' && goal.kind !== 'investment') throw new TypeError('Unsupported capital goal kind.')
  if (!Number.isSafeInteger(goal.target.minorUnits) || goal.target.minorUnits <= 0) throw new RangeError('Goal target must be a positive safe integer.')
  if (!goal.accountId.trim()) throw new TypeError('A linked account is required.')
  if (goal.targetDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(goal.targetDate)) throw new TypeError('Target date must use YYYY-MM-DD.')
  if (goal.targetDate !== null) {
    const date = new Date(goal.targetDate + 'T12:00:00.000Z')
    if (Number.isNaN(date.getTime()) || localDateString(date, 'UTC') !== goal.targetDate) throw new TypeError('Target date must be a valid calendar date.')
  }
  if (accounts) {
    const account = accounts.find(item => item.id === goal.accountId && item.deleted_at === null)
    if (!account) throw new TypeError('The linked account does not exist or is archived.')
    if (account.type === 'credit') throw new TypeError('Credit-card accounts cannot hold a capital goal.')
    if (account.openingBalance.currency !== goal.target.currency) throw new TypeError('Goal and linked account currencies must match.')
  }
}

export function calculateCapitalGoalProgress(goal: CapitalGoal, account: FinancialAccount, balanceMinorUnits: number) {
  validateCapitalGoal(goal, [account])
  if (!Number.isSafeInteger(balanceMinorUnits)) throw new RangeError('Account balance must be a safe integer.')
  const currentMinorUnits = Math.max(0, balanceMinorUnits)
  const remainingMinorUnits = Math.max(0, goal.target.minorUnits - currentMinorUnits)
  const progressPercent = Math.min(100, currentMinorUnits / goal.target.minorUnits * 100)
  return { currentMinorUnits, remainingMinorUnits, progressPercent }
}


/** Equal monthly contribution needed from the current month through the target month; excludes interest and returns null without a future target month. */
export function calculateRequiredMonthlyContribution(goal: CapitalGoal, currentMinorUnits: number, referenceDate = new Date()): { minorUnits: number; monthsRemaining: number } | null {
  if (!Number.isSafeInteger(currentMinorUnits)) throw new RangeError('Current capital must be a safe integer.')
  if (!goal.targetDate) return null
  const target = new Date(goal.targetDate + 'T12:00:00.000Z')
  if (Number.isNaN(target.getTime()) || localDateString(target, 'UTC') !== goal.targetDate) throw new TypeError('Target date must be a valid calendar date.')
  const [targetYear, targetMonth] = goal.targetDate.split('-').slice(0, 2).map(Number)
  const [currentYear, currentMonthNumber] = localMonthKey(referenceDate).split('-').map(Number)
  const monthsRemaining = (targetYear - currentYear) * 12 + targetMonth - currentMonthNumber + 1
  if (monthsRemaining <= 0) return null
  const remaining = Math.max(0, goal.target.minorUnits - Math.max(0, currentMinorUnits))
  const monthly = Number((BigInt(remaining) + BigInt(monthsRemaining) - 1n) / BigInt(monthsRemaining))
  return { minorUnits: monthly, monthsRemaining }
}


export interface CapitalGoalHistoryPoint {
  month: string
  balanceMinorUnits: number
  netChangeMinorUnits: number
  contributionsMinorUnits: number
  withdrawalsMinorUnits: number
}

/** Builds a monthly balance history from movements on the dedicated linked account. */
export function calculateCapitalGoalHistory(
  goal: CapitalGoal,
  account: FinancialAccount,
  transactions: import('./transaction').FinancialTransaction[],
  referenceDate = new Date()
): CapitalGoalHistoryPoint[] {
  validateCapitalGoal(goal, [account])
  const monthlyChanges = new Map<string, { net: number; contributions: number; withdrawals: number }>()
  for (const transaction of transactions) {
    if (transaction.deleted_at !== null || transaction.amount.currency !== goal.target.currency) continue
    const isSource = transaction.accountId === account.id
    const isDestination = transaction.kind === 'transfer' && transaction.destinationAccountId === account.id
    if (!isSource && !isDestination) continue
    let change = 0
    if (transaction.kind === 'transfer') change = isSource ? -transaction.amount.minorUnits : transaction.amount.minorUnits
    else if (isSource) change = transaction.kind === 'income' ? transaction.amount.minorUnits : -transaction.amount.minorUnits
    const month = localMonthKey(new Date(transaction.occurredAt))
    if (!/^\d{4}-\d{2}$/.test(month)) continue
    const item = monthlyChanges.get(month) ?? { net: 0, contributions: 0, withdrawals: 0 }
    item.net += change
    if (change > 0) item.contributions += change
    if (change < 0) item.withdrawals += -change
    if (![item.net, item.contributions, item.withdrawals].every(Number.isSafeInteger)) throw new RangeError('Monthly capital movement exceeds the safe integer range.')
    monthlyChanges.set(month, item)
  }
  const currentMonth = localMonthKey(referenceDate)
  const months = [...monthlyChanges.keys()].sort()
  const startMonth = months[0] ?? currentMonth
  const [startYear, startNumber] = startMonth.split('-').map(Number)
  const [endYear, endNumber] = currentMonth.split('-').map(Number)
  const totalMonths = Math.max(1, (endYear - startYear) * 12 + endNumber - startNumber + 1)
  if (totalMonths > 240) throw new RangeError('Capital history exceeds the 20-year display limit.')
  let balance = account.openingBalance.minorUnits
  const history: CapitalGoalHistoryPoint[] = []
  for (let offset = 0; offset < totalMonths; offset++) {
    const date = new Date(Date.UTC(startYear, startNumber - 1 + offset, 1, 12))
    const month = localMonthKey(date, 'UTC')
    const movement = monthlyChanges.get(month) ?? { net: 0, contributions: 0, withdrawals: 0 }
    balance += movement.net
    if (!Number.isSafeInteger(balance)) throw new RangeError('Capital history balance exceeds the safe integer range.')
    history.push({ month, balanceMinorUnits: Math.max(0, balance), netChangeMinorUnits: movement.net, contributionsMinorUnits: movement.contributions, withdrawalsMinorUnits: movement.withdrawals })
  }
  return history
}
