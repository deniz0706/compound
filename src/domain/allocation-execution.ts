import type { FinancialAccount } from './account'
import type { CapitalGoal } from './capital-goal'
import type { Money } from './money'
import { calculateIncomeAllocation } from './allocation'
import type { AllocationRule } from './allocation'
import { newRecordMetadata } from './record'
import type { FinancialTransaction } from './transaction'

export interface AllocationTransferInput {
  amount: Money
  obligations?: Money[]
  rule: Pick<AllocationRule, 'spendingBasisPoints' | 'emergencyBasisPoints' | 'investmentBasisPoints'>
  sourceAccount: FinancialAccount
  emergencyGoal?: CapitalGoal
  investmentGoal?: CapitalGoal
  accounts: FinancialAccount[]
  occurredAt: string
  note: string
}

/** Shared execution path for both post-income suggestions and manual allocation. */
export function buildAllocationTransfers(input: AllocationTransferInput): { split: ReturnType<typeof calculateIncomeAllocation>; transfers: FinancialTransaction[] } {
  const { amount, obligations = [], rule, sourceAccount, emergencyGoal, investmentGoal, accounts, occurredAt, note } = input
  if (sourceAccount.deleted_at !== null || sourceAccount.archivedAt != null || sourceAccount.type === 'credit' || sourceAccount.openingBalance.currency !== amount.currency) {
    throw new TypeError('Dağıtım için etkin, kredi kartı olmayan ve tutarla aynı para birimindeki kaynak hesabı seç.')
  }
  if (!Number.isFinite(Date.parse(occurredAt))) throw new TypeError('Dağıtım tarihi geçersiz.')
  const split = calculateIncomeAllocation(amount, obligations, rule)
  const transfers: FinancialTransaction[] = []
  const addTransfer = (goal: CapitalGoal | undefined, expectedKind: CapitalGoal['kind'], share: Money, title: string) => {
    if (share.minorUnits <= 0) return
    if (!goal || goal.kind !== expectedKind) throw new TypeError(expectedKind === 'emergency' ? 'Acil durum payı için geçerli bir hedef seç.' : 'Yatırım payı için geçerli bir hedef seç.')
    const destination = accounts.find(item => item.id === goal.accountId && item.deleted_at === null && item.archivedAt == null)
    if (!destination || destination.type === 'credit' || destination.openingBalance.currency !== amount.currency) {
      throw new TypeError('Sermaye hedefinin bağlı hesabı etkin, kredi kartı olmayan ve aynı para biriminde olmalı.')
    }
    if (destination.id === sourceAccount.id) throw new TypeError('Kaynak hesap hedef hesapla aynı olamaz.')
    transfers.push({
      ...newRecordMetadata(new Date(occurredAt)),
      kind: 'transfer', amount: share, title, categoryId: null,
      accountId: sourceAccount.id, destinationAccountId: destination.id,
      occurredAt, note
    })
  }
  addTransfer(emergencyGoal, 'emergency', split.emergency, 'Acil durum rezervi aktarımı')
  addTransfer(investmentGoal, 'investment', split.investment, 'Yatırım sermayesi aktarımı')
  return { split, transfers }
}
