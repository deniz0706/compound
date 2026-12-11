import type { FinancialAccount } from './account'
import type { CardStatementRecord } from './card-statement-record'
import type { FinancialDebt } from './debt'
import type { PaymentCommitment, PaymentCommitmentOrigin, PaymentSettlement } from './obligation'
import { getPaymentCommitmentSourceKey } from './obligation'
import { getInstallmentPaidMinorUnits } from './installment-plan'
import { forecastRecurringOccurrences, type RecurringTransaction } from './recurring-transaction'
import type { FinancialTransaction } from './transaction'

export interface PaymentCommitmentMigrationInput {
  accounts: FinancialAccount[]
  obligations: PaymentCommitment[]
  statements: CardStatementRecord[]
  debts: FinancialDebt[]
  transactions: FinancialTransaction[]
  recurringTemplates: RecurringTransaction[]
  fromDate: string
  throughDate: string
}

export type PaymentMigrationDecision = 'safe' | 'review' | 'excluded'

export interface PaymentMigrationCandidate {
  sourceKey: string
  origin: PaymentCommitmentOrigin
  title: string
  dueOn: string
  amountMinorUnits: number
  currency: string
  accountId: string | null
  settlements: PaymentSettlement[]
  manualSettledAt: string | null
  decision: PaymentMigrationDecision
  reasons: string[]
}

export interface PaymentCommitmentMigrationReport {
  sourceCounts: {
    manualObligations: number
    statements: number
    debts: number
    installmentPlans: number
    installmentOccurrences: number
    recurringTemplates: number
    recurringOccurrences: number
    legacyManualPaid: number
  }
  candidates: PaymentMigrationCandidate[]
  duplicateSourceKeys: string[]
  missingTransactionReferences: string[]
  missingAccountReferences: string[]
  sharedTransferReferences: string[]
  overallocatedTransferReferences: string[]
  summary: { safe: number; review: number; excluded: number }
}

/**
 * Dry-run only: this function never writes, mutates source records, or guesses
 * that two records are equivalent from title/date/amount. Any cross-domain
 * transfer reference is surfaced for explicit review before a write-through migration.
 */
export function buildPaymentCommitmentMigrationReport(
  input: PaymentCommitmentMigrationInput
): PaymentCommitmentMigrationReport {
  const { accounts, obligations, statements, debts, transactions, recurringTemplates, fromDate, throughDate } = input
  const accountById = new Map(accounts.map(account => [account.id, account]))
  const transactionById = new Map(transactions.map(transaction => [transaction.id, transaction]))
  const activeStatements = statements.filter(item => item.deleted_at === null)
  const activeDebts = debts.filter(item => item.deleted_at === null && item.status === 'active')
  const activeTransactions = transactions.filter(item => item.deleted_at === null)
  const activeTemplates = recurringTemplates.filter(item => item.deleted_at === null && item.status === 'active')
  const existingKeys = new Set<string>()
  const duplicateSourceKeys = new Set<string>()
  for (const obligation of obligations) {
    if (obligation.deleted_at !== null) continue
    const key = getPaymentCommitmentSourceKey(obligation)
    if (existingKeys.has(key)) duplicateSourceKeys.add(key)
    existingKeys.add(key)
  }

  const transferUsage = new Map<string, { sources: Set<string>; allocatedMinorUnits: number }>()
  const recordTransferUsage = (transactionId: string, source: string, amountMinorUnits: number) => {
    const usage = transferUsage.get(transactionId) ?? { sources: new Set<string>(), allocatedMinorUnits: 0 }
    usage.sources.add(source)
    usage.allocatedMinorUnits += amountMinorUnits
    transferUsage.set(transactionId, usage)
  }
  let installmentPlans = 0
  let installmentOccurrences = 0
  for (const statement of activeStatements) {
    for (const payment of statement.payments) recordTransferUsage(payment.transactionId, 'statement:' + statement.id, payment.amountMinorUnits)
  }
  for (const purchase of activeTransactions) {
    const plan = purchase.installmentPlan
    if (!plan) continue
    installmentPlans += 1
    installmentOccurrences += plan.installments.length
    plan.installments.forEach((part, index) => {
      for (const payment of part.payments ?? []) {
        recordTransferUsage(payment.transactionId, 'installment:' + purchase.id + ':' + index, payment.amountMinorUnits)
      }
    })
  }
  const sharedTransferReferences = [...transferUsage.entries()].filter(([, usage]) => usage.sources.size > 1).map(([id]) => id).sort()
  const sharedTransferSet = new Set(sharedTransferReferences)
  const overallocatedTransferReferences = [...transferUsage.entries()].filter(([id, usage]) => {
    const transaction = transactionById.get(id)
    return Boolean(transaction && usage.allocatedMinorUnits > transaction.amount.minorUnits)
  }).map(([id]) => id).sort()
  const missingTransactionReferences = new Set<string>()
  const missingAccountReferences = new Set<string>()
  for (const obligation of obligations) {
    const account = obligation.accountId ? accountById.get(obligation.accountId) : undefined
    if (obligation.deleted_at === null && obligation.accountId &&
        (!account || account.deleted_at !== null || account.openingBalance.currency !== obligation.amount.currency)) {
      missingAccountReferences.add('obligation:' + obligation.id + ':' + obligation.accountId)
    }
  }
  const candidates: PaymentMigrationCandidate[] = []
  const proposedSourceKeys = new Set<string>()

  const addCandidate = (candidate: PaymentMigrationCandidate) => {
    const existing = existingKeys.has(candidate.sourceKey)
    if (existing) {
      candidate.decision = 'excluded'
      candidate.reasons.push('Bu kaynak olayı için taahhüt kaydı zaten var.')
    } else if (proposedSourceKeys.has(candidate.sourceKey)) {
      duplicateSourceKeys.add(candidate.sourceKey)
      candidate.decision = 'excluded'
      candidate.reasons.push('Aynı kaynak olayı için raporda yinelenen aday bulundu.')
    } else {
      proposedSourceKeys.add(candidate.sourceKey)
    }
    candidates.push(candidate)
  }

  for (const statement of activeStatements) {
    if (statement.actualMinimumPaymentMinorUnits <= 0) continue
    const origin: PaymentCommitmentOrigin = { kind: 'card-statement', statementId: statement.id }
    const sourceKey = getPaymentCommitmentSourceKey({
      id: 'preview', origin
    } as PaymentCommitment)
    const settlements: PaymentSettlement[] = []
    const reasons: string[] = []
    const statementAccount = accountById.get(statement.accountId)
    if (!statementAccount || statementAccount.deleted_at !== null || statementAccount.openingBalance.currency !== statement.currency) {
      missingAccountReferences.add('statement:' + statement.id + ':' + statement.accountId)
      reasons.push('Ekstre hesabı bulunamadı veya silinmiş.')
    }
    let remaining = statement.actualMinimumPaymentMinorUnits
    for (const payment of [...statement.payments].sort((a, b) => a.paidAt.localeCompare(b.paidAt) || a.transactionId.localeCompare(b.transactionId))) {
      const transaction = transactionById.get(payment.transactionId)
      if (!transaction || transaction.deleted_at !== null || transaction.kind !== 'transfer' ||
          transaction.amount.currency !== statement.currency || payment.amountMinorUnits > transaction.amount.minorUnits) {
        missingTransactionReferences.add('statement:' + statement.id + ':' + payment.transactionId)
        reasons.push('Ekstre ödeme referansı eksik veya geçersiz: ' + payment.transactionId)
        continue
      }
      if (sharedTransferSet.has(payment.transactionId)) reasons.push('Transfer başka bir ödeme kaydında da kullanılıyor: ' + payment.transactionId)
      if (overallocatedTransferReferences.includes(payment.transactionId)) reasons.push('Transfer mutabakat toplamı gerçek hareket tutarını aşıyor: ' + payment.transactionId)
      const allocated = Math.min(remaining, payment.amountMinorUnits)
      if (allocated > 0) settlements.push({ transactionId: payment.transactionId, amount: { minorUnits: allocated, currency: statement.currency }, paidAt: payment.paidAt })
      remaining -= allocated
    }
    if (reasons.length) reasons.push('Ekstre asgari ödeme hedefi ve tam ekstre bakiyesi farklıdır; transfer paylaştırması onaylanmalı.')
    addCandidate({
      sourceKey, origin, title: 'Kredi kartı ekstresi · Asgari ödeme',
      dueOn: statement.paymentDueDate, amountMinorUnits: statement.actualMinimumPaymentMinorUnits,
      currency: statement.currency, accountId: statement.accountId, settlements,
      manualSettledAt: null, decision: reasons.length ? 'review' : 'safe', reasons
    })
  }

  for (const purchase of activeTransactions) {
    const plan = purchase.installmentPlan
    if (!plan) continue
    plan.installments.forEach((part, index) => {
      const paid = getInstallmentPaidMinorUnits(part)
      const remaining = part.status === 'paid' ? 0 : Math.max(0, part.amountMinorUnits - paid)
      const origin: PaymentCommitmentOrigin = { kind: 'installment', purchaseTransactionId: purchase.id, installmentIndex: index }
      const sourceKey = getPaymentCommitmentSourceKey({ id: 'preview', origin } as PaymentCommitment)
      const settlements: PaymentSettlement[] = []
      const reasons: string[] = []
      const purchaseAccount = accountById.get(purchase.accountId)
      if (!purchaseAccount || purchaseAccount.deleted_at !== null || purchaseAccount.openingBalance.currency !== purchase.amount.currency) {
        missingAccountReferences.add('installment:' + purchase.id + ':' + purchase.accountId)
        reasons.push('Taksit satın alım hesabı bulunamadı veya silinmiş.')
      }
      for (const payment of part.payments ?? []) {
        const transaction = transactionById.get(payment.transactionId)
        if (!transaction || transaction.deleted_at !== null || transaction.kind !== 'transfer' ||
            transaction.amount.currency !== purchase.amount.currency || payment.amountMinorUnits > transaction.amount.minorUnits) {
          missingTransactionReferences.add('installment:' + purchase.id + ':' + index + ':' + payment.transactionId)
          reasons.push('Taksit ödeme referansı eksik veya geçersiz: ' + payment.transactionId)
          continue
        }
        if (sharedTransferSet.has(payment.transactionId)) reasons.push('Transfer başka bir ödeme kaydında da kullanılıyor: ' + payment.transactionId)
        if (overallocatedTransferReferences.includes(payment.transactionId)) reasons.push('Transfer mutabakat toplamı gerçek hareket tutarını aşıyor: ' + payment.transactionId)
        settlements.push({ transactionId: payment.transactionId, amount: { minorUnits: payment.amountMinorUnits, currency: purchase.amount.currency }, paidAt: payment.paidAt })
      }
      if (part.status === 'paid' && settlements.length === 0) {
        reasons.push('Eski kayıtta taksit manuel ödenmiş; banka hareketi kanıtı yok.')
      }
      if (remaining === 0 && part.status === 'pending') reasons.push('Ödeme dağılımı taksit tutarını karşılıyor ancak kaynak durumuyla çelişiyor.')
      addCandidate({
        sourceKey, origin,
        title: purchase.title + ' · ' + (index + 1) + '/' + plan.count + '. taksit',
        dueOn: part.dueOn, amountMinorUnits: part.amountMinorUnits, currency: purchase.amount.currency,
        accountId: purchase.accountId, settlements,
        manualSettledAt: part.status === 'paid' && settlements.length === 0 ? part.paidAt : null,
        decision: reasons.length ? 'review' : 'safe', reasons
      })
    })
  }

  const recurringOccurrences = forecastRecurringOccurrences(activeTemplates, fromDate, throughDate)
  for (const occurrence of recurringOccurrences) {
    if (occurrence.kind !== 'expense') continue
    const origin: PaymentCommitmentOrigin = { kind: 'recurring', templateId: occurrence.templateId, dueOn: occurrence.dueOn }
    const sourceKey = getPaymentCommitmentSourceKey({ id: 'preview', origin } as PaymentCommitment)
    const manualOverlap = obligations.some(item =>
      item.deleted_at === null && item.status !== 'cancelled' &&
      item.dueOn === occurrence.dueOn && item.amount.currency === occurrence.amount.currency &&
      item.amount.minorUnits === occurrence.amount.minorUnits &&
      item.title.trim().toLocaleLowerCase('tr-TR') === occurrence.title.trim().toLocaleLowerCase('tr-TR')
    )
    const recurringAccount = accountById.get(occurrence.accountId)
    if (!recurringAccount || recurringAccount.deleted_at !== null || recurringAccount.openingBalance.currency !== occurrence.amount.currency) {
      missingAccountReferences.add('recurring:' + occurrence.templateId + ':' + occurrence.accountId)
    }
    addCandidate({
      sourceKey, origin, title: occurrence.title, dueOn: occurrence.dueOn,
      amountMinorUnits: occurrence.amount.minorUnits, currency: occurrence.amount.currency,
      accountId: occurrence.accountId, settlements: [], manualSettledAt: null,
      decision: manualOverlap || !recurringAccount || recurringAccount.deleted_at !== null || recurringAccount.openingBalance.currency !== occurrence.amount.currency ? 'review' : 'safe',
      reasons: [
        ...(manualOverlap ? ['Aynı tarih/tutar/başlıkta manuel ödeme var; otomatik eşleştirme yapılmadı.'] : []),
        ...(!recurringAccount || recurringAccount.deleted_at !== null ? ['Tekrarlayan ödeme hesabı bulunamadı veya silinmiş.'] : []),
        ...(recurringAccount && recurringAccount.openingBalance.currency !== occurrence.amount.currency ? ['Tekrarlayan ödeme ile hesap para birimi uyuşmuyor.'] : [])
      ]
    })
  }

  for (const debt of activeDebts) {
    if (!transactionById.has(debt.originTransactionId)) missingTransactionReferences.add('debt-origin:' + debt.id + ':' + debt.originTransactionId)
    for (const repayment of debt.repayments) {
      const transaction = transactionById.get(repayment.transactionId)
      if (!transaction || transaction.deleted_at !== null) missingTransactionReferences.add('debt-repayment:' + debt.id + ':' + repayment.transactionId)
    }
    if (!debt.dueOn || debt.outstandingPrincipalMinorUnits <= 0) continue
    const origin: PaymentCommitmentOrigin = { kind: 'debt', debtId: debt.id }
    const sourceKey = getPaymentCommitmentSourceKey({ id: 'preview', origin } as PaymentCommitment)
    const linkedDue = debt.repayments.some(repayment => !transactionById.has(repayment.transactionId))
    addCandidate({
      sourceKey, origin, title: debt.title, dueOn: debt.dueOn,
      amountMinorUnits: debt.outstandingPrincipalMinorUnits, currency: debt.principal.currency,
      accountId: null, settlements: [], manualSettledAt: null, decision: 'review',
      reasons: [
        'Borç kaydındaki tek vade, gerçek taksit planı olarak doğrulanmış değil.',
        ...(linkedDue ? ['Borç geri ödeme geçmişinde eksik işlem referansı var.'] : [])
      ]
    })
  }

  const summary = candidates.reduce((result, candidate) => {
    result[candidate.decision] += 1
    return result
  }, { safe: 0, review: 0, excluded: 0 })

  return {
    sourceCounts: {
      manualObligations: obligations.filter(item => item.deleted_at === null).length,
      statements: activeStatements.length,
      debts: activeDebts.length,
      installmentPlans,
      installmentOccurrences,
      recurringTemplates: activeTemplates.length,
      recurringOccurrences: recurringOccurrences.filter(item => item.kind === 'expense').length,
      legacyManualPaid: obligations.filter(item => item.deleted_at === null && item.status === 'paid' &&
        (item.origin === undefined || item.origin.kind === 'manual') && !item.manualSettledAt && !(item.settlements?.length)).length
    },
    candidates,
    duplicateSourceKeys: [...duplicateSourceKeys].sort(),
    missingTransactionReferences: [...missingTransactionReferences].sort(),
    missingAccountReferences: [...missingAccountReferences].sort(),
    sharedTransferReferences,
    overallocatedTransferReferences,
    summary
  }
}
