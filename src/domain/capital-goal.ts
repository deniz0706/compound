import type { FinancialAccount } from './account'
import type { Money } from './money'
import type { RecordMetadata } from './record'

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
  if (goal.targetDate !== null && !/^\\d{4}-\\d{2}-\\d{2}$/.test(goal.targetDate)) throw new TypeError('Target date must use YYYY-MM-DD.')
  if (goal.targetDate !== null) {
    const date = new Date(goal.targetDate + 'T12:00:00')
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== goal.targetDate) throw new TypeError('Target date must be a valid calendar date.')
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
