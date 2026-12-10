import type { FinancialAccount } from './account'
import type { FinancialTransaction } from './transaction'
import { calculateAccountBalance } from './account'

export interface ReconciliationResult { accountId: string; recordedMinorUnits: number; actualMinorUnits: number; differenceMinorUnits: number; needsAdjustment: boolean }

export function calculateReconciliation(account: FinancialAccount, transactions: FinancialTransaction[], actualMinorUnits: number): ReconciliationResult {
  if (!Number.isSafeInteger(actualMinorUnits)) throw new RangeError('Mutabakat bakiyesi kuruş cinsinden tam sayı olmalı.')
  const recordedMinorUnits = calculateAccountBalance(account, transactions)
  const differenceMinorUnits = actualMinorUnits - recordedMinorUnits
  if (!Number.isSafeInteger(differenceMinorUnits)) throw new RangeError('Mutabakat farkı güvenli sayı sınırını aşıyor.')
  return { accountId:account.id, recordedMinorUnits, actualMinorUnits, differenceMinorUnits, needsAdjustment:differenceMinorUnits!==0 }
}
