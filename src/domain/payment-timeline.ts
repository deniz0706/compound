import type { FinancialAccount } from './account'
import type { FinancialDebt } from './debt'
import type { FinancialObligation } from './obligation'
import type { RecurringForecastOccurrence } from './recurring-transaction'
import type { FinancialTransaction } from './transaction'
import type { Money } from './money'
import { getInstallmentPaidMinorUnits } from './installment-plan'
import type { CardStatementRecord } from './card-statement-record'
import { buildLatestCardStatement } from './card-statement'
import { getCardStatementMinimumDueRemainingMinorUnits } from './card-statement-record'

export type PaymentTimelineKind = 'obligation' | 'card-statement' | 'installment' | 'debt' | 'debt-repayment' | 'recurring'
export type PaymentTimelineStatus = 'upcoming' | 'overdue' | 'paid' | 'forecast'

export interface PaymentTimelineItem {
  id: string
  date: string
  title: string
  subtitle: string
  amount: Money
  kind: PaymentTimelineKind
  status: PaymentTimelineStatus
  accountName: string | null
}

export interface PaymentTimelineInput {
  accounts: FinancialAccount[]
  obligations: FinancialObligation[]
  debts: FinancialDebt[]
  transactions: FinancialTransaction[]
  recurring: RecurringForecastOccurrence[]
  statements: CardStatementRecord[]
  today: string
}

/** Builds one read-only chronology from the existing payment records. Source records remain independently editable. */
export function buildPaymentTimeline(input: PaymentTimelineInput): PaymentTimelineItem[] {
  const { accounts, obligations, debts, transactions, recurring, statements, today } = input
  const accountName = (id: string | null | undefined) => id ? accounts.find(item => item.id === id)?.name ?? null : null
  const rows: PaymentTimelineItem[] = []

  for (const item of obligations) {
    if (item.deleted_at !== null || item.status === 'cancelled') continue
    rows.push({
      id: 'obligation:' + item.id, date: item.dueOn, title: item.title,
      subtitle: 'Elle eklenen ödeme', amount: item.amount, kind: 'obligation',
      status: item.status === 'paid' ? 'paid' : item.dueOn < today ? 'overdue' : 'upcoming',
      accountName: accountName(item.accountId)
    })
  }

  for (const statement of statements) {
    if (statement.deleted_at !== null) continue
    const remaining = getCardStatementMinimumDueRemainingMinorUnits(statement)
    if (remaining <= 0) continue
    rows.push({
      id: 'statement:' + statement.id, date: statement.paymentDueDate,
      title: (accountName(statement.accountId) ?? 'Kredi kartı') + ' · Asgari ekstre ödemesi',
      subtitle: statement.closingDate + ' kesim tarihli ekstre', amount: { minorUnits: remaining, currency: statement.currency },
      kind: 'card-statement', status: statement.paymentDueDate < today ? 'overdue' : 'upcoming',
      accountName: accountName(statement.accountId)
    })
  }

  for (const account of accounts.filter(item => item.type === 'credit' && item.deleted_at === null && item.archivedAt == null)) {
    const estimate = buildLatestCardStatement(account, transactions, new Date(today + 'T12:00:00'))
    if (!estimate || estimate.statementBalanceMinorUnits <= 0) continue
    const recorded = statements.some(item => item.deleted_at === null && item.accountId === account.id && item.closingDate === estimate.closingDate)
    if (recorded) continue
    const amount = estimate.minimumPaymentMinorUnits ?? estimate.statementBalanceMinorUnits
    if (amount <= 0) continue
    rows.push({
      id: 'estimated-statement:' + account.id + ':' + estimate.closingDate,
      date: estimate.paymentDueDate,
      title: account.name + ' · Tahmini ekstre ödemesi',
      subtitle: estimate.minimumPaymentMinorUnits === null ? 'Tahmini ekstre borcu · ' + estimate.closingDate : 'Tahmini asgari ödeme · ' + estimate.closingDate,
      amount: { minorUnits: amount, currency: estimate.currency },
      kind: 'card-statement',
      status: estimate.paymentDueDate < today ? 'overdue' : 'upcoming',
      accountName: account.name
    })
  }

  for (const purchase of transactions) {
    if (purchase.deleted_at !== null || !purchase.installmentPlan) continue
    purchase.installmentPlan.installments.forEach((part, index) => {
      const paid = getInstallmentPaidMinorUnits(part)
      const remaining = part.status === 'paid' ? 0 : Math.max(0, part.amountMinorUnits - paid)
      if (remaining <= 0) return
      rows.push({
        id: 'installment:' + purchase.id + ':' + index, date: part.dueOn,
        title: purchase.title + ' · ' + (index + 1) + '/' + purchase.installmentPlan!.count + '. taksit',
        subtitle: accountName(purchase.accountId) ?? 'Kredi kartı taksiti',
        amount: { minorUnits: remaining, currency: purchase.amount.currency },
        kind: 'installment', status: part.dueOn < today ? 'overdue' : 'upcoming',
        accountName: accountName(purchase.accountId)
      })
    })
  }

  for (const debt of debts) {
    if (debt.deleted_at !== null) continue
    if (debt.status === 'active' && debt.dueOn && debt.outstandingPrincipalMinorUnits > 0) {
      rows.push({
        id: 'debt:' + debt.id, date: debt.dueOn, title: debt.title,
        subtitle: (debt.direction === 'payable' ? 'Ödenecek borç' : 'Tahsil edilecek alacak') + ' · ' + debt.counterparty,
        amount: { minorUnits: debt.outstandingPrincipalMinorUnits, currency: debt.principal.currency },
        kind: 'debt', status: debt.dueOn < today ? 'overdue' : 'upcoming', accountName: null
      })
    }
    for (const repayment of debt.repayments) {
      rows.push({
        id: 'debt-repayment:' + repayment.transactionId, date: repayment.paidOn,
        title: debt.title + (debt.direction === 'payable' ? ' · Geri ödeme' : ' · Tahsilat'),
        subtitle: debt.counterparty + ' · Gerçekleşen hareket',
        amount: repayment.amount, kind: 'debt-repayment', status: 'paid', accountName: null
      })
    }
  }

  for (const item of recurring) {
    if (item.kind !== 'expense') continue
    const represented = obligations.some(obligation =>
      obligation.deleted_at === null && obligation.status !== 'cancelled' &&
      obligation.dueOn === item.dueOn && obligation.amount.currency === item.amount.currency &&
      obligation.amount.minorUnits === item.amount.minorUnits &&
      obligation.title.trim().toLocaleLowerCase('tr-TR') === item.title.trim().toLocaleLowerCase('tr-TR')
    )
    if (represented) continue
    rows.push({
      id: 'recurring:' + item.templateId + ':' + item.dueOn, date: item.dueOn,
      title: item.title, subtitle: item.frequency === 'once' ? 'Tek seferlik ödeme tahmini' : 'Tekrarlayan ödeme tahmini',
      amount: item.amount, kind: 'recurring', status: 'forecast', accountName: accountName(item.accountId)
    })
  }

  return rows.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'tr-TR') || a.id.localeCompare(b.id))
}
