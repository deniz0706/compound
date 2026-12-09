import type { Money } from './money'
import type { RecordMetadata } from './record'

export type AccountType = 'cash' | 'bank' | 'savings' | 'investment' | 'credit'

export interface FinancialAccount extends RecordMetadata {
  name: string
  type: AccountType
  openingBalance: Money
  institution: string | null
}

export function validateAccount(account: FinancialAccount): void {
  if (!account.name.trim()) throw new TypeError('Account name is required.')
  if (!Number.isSafeInteger(account.openingBalance.minorUnits)) {
    throw new RangeError('Account opening balance must use integer minor units.')
  }
}