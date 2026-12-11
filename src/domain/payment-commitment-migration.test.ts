import { describe, expect, it } from 'vitest'
import { buildPaymentCommitmentMigrationReport } from './payment-commitment-migration'
import type { FinancialAccount } from './account'
import type { FinancialObligation } from './obligation'
import type { CardStatementRecord } from './card-statement-record'
import type { FinancialTransaction } from './transaction'
import type { RecurringTransaction } from './recurring-transaction'

const metadata = { created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z', deleted_at: null, owner_id: null }
const bank: FinancialAccount = { ...metadata, id: 'bank', name: 'Banka', type: 'bank', openingBalance: { minorUnits: 100000, currency: 'TRY' }, institution: null }
const card: FinancialAccount = { ...metadata, id: 'card', name: 'Kart', type: 'credit', openingBalance: { minorUnits: 0, currency: 'TRY' }, institution: null }
const manual: FinancialObligation = {
  ...metadata, id: 'manual-rent', title: 'Kira', amount: { minorUnits: 100000, currency: 'TRY' },
  dueOn: '2026-12-15', accountId: 'bank', status: 'pending', note: null
}
const transfer: FinancialTransaction = {
  ...metadata, id: 'transfer-1', kind: 'transfer', amount: { minorUnits: 50000, currency: 'TRY' },
  title: 'Kart ödemesi', categoryId: null, accountId: 'bank', destinationAccountId: 'card',
  occurredAt: '2026-12-05T12:00:00.000Z', note: null
}
const statement: CardStatementRecord = {
  ...metadata, id: 'statement-1', accountId: 'card', currency: 'TRY',
  closingDate: '2026-11-25', paymentDueDate: '2026-12-20',
  statementBalanceMinorUnits: 80000, actualMinimumPaymentMinorUnits: 20000,
  payments: [{ transactionId: 'transfer-1', amountMinorUnits: 10000, paidAt: '2026-12-05T12:00:00.000Z' }]
}
const purchase: FinancialTransaction = {
  ...metadata, id: 'purchase-1', kind: 'expense', amount: { minorUnits: 30000, currency: 'TRY' },
  title: 'Telefon', categoryId: null, accountId: 'card', destinationAccountId: null,
  occurredAt: '2026-10-01T12:00:00.000Z', note: null,
  installmentPlan: {
    count: 2, firstDueOn: '2026-12-15',
    installments: [
      { dueOn: '2026-12-15', amountMinorUnits: 15000, status: 'pending', paidAt: null, payments: [{ transactionId: 'transfer-1', amountMinorUnits: 5000, paidAt: '2026-12-05T12:00:00.000Z' }] },
      { dueOn: '2027-01-15', amountMinorUnits: 15000, status: 'pending', paidAt: null, payments: [] }
    ]
  }
}
const recurring: RecurringTransaction = {
  ...metadata, id: 'rent-template', title: 'Kira', kind: 'expense',
  amount: { minorUnits: 100000, currency: 'TRY' }, accountId: 'bank',
  categoryId: null, frequency: 'monthly', interval: 1, nextDueOn: '2026-12-15',
  anchorDay: 15, anchorMonth: 12, endDate: null, status: 'active', note: null
}

describe('payment commitment migration dry run', () => {
  it('surfaces shared statement/installment transfer evidence for review without double-counting it', () => {
    const report = buildPaymentCommitmentMigrationReport({
      accounts: [bank, card], obligations: [], statements: [statement], debts: [], transactions: [transfer, purchase],
      recurringTemplates: [], fromDate: '2026-12-01', throughDate: '2026-12-31'
    })
    expect(report.sharedTransferReferences).toEqual(['transfer-1'])
    expect(report.candidates).toHaveLength(3)
    expect(report.candidates.filter(candidate => candidate.decision === 'review')).toHaveLength(2)
    expect(report.candidates.find(candidate => candidate.origin.kind === 'card-statement')?.amountMinorUnits).toBe(20000)
    expect(report.candidates.find(candidate => candidate.origin.kind === 'card-statement')?.settlements[0].amount.minorUnits).toBe(10000)
    expect(report.candidates.find(candidate => candidate.origin.kind === 'installment')?.reasons.join(' ')).toContain('başka bir ödeme kaydında')
  })

  it('detects allocations that exceed one real transfer across statement and installment sources', () => {
    const smallTransfer = { ...transfer, amount: { minorUnits: 10000, currency: 'TRY' as const } }
    const report = buildPaymentCommitmentMigrationReport({
      accounts: [bank, card], obligations: [], statements: [statement], debts: [],
      transactions: [smallTransfer, purchase], recurringTemplates: [],
      fromDate: '2026-12-01', throughDate: '2026-12-31'
    })
    expect(report.sharedTransferReferences).toContain('transfer-1')
    expect(report.overallocatedTransferReferences).toContain('transfer-1')
    expect(report.candidates.filter(candidate => candidate.settlements.some(item => item.transactionId === 'transfer-1')).every(candidate => candidate.decision === 'review')).toBe(true)
  })

  it('detects a transfer allocated across multiple statements, not only cross-domain overlaps', () => {
    const secondStatement = { ...statement, id: 'statement-2', closingDate: '2026-12-01', paymentDueDate: '2027-01-05' }
    const report = buildPaymentCommitmentMigrationReport({
      accounts: [bank, card], obligations: [], statements: [statement, secondStatement], debts: [],
      transactions: [transfer], recurringTemplates: [],
      fromDate: '2026-12-01', throughDate: '2026-12-31'
    })
    expect(report.sharedTransferReferences).toEqual(['transfer-1'])
    expect(report.candidates.every(candidate => candidate.decision === 'review')).toBe(true)
  })

  it('does not auto-match a recurring occurrence to a manual payment by title/date/amount', () => {
    const report = buildPaymentCommitmentMigrationReport({
      accounts: [bank, card], obligations: [manual], statements: [], debts: [], transactions: [],
      recurringTemplates: [recurring], fromDate: '2026-12-01', throughDate: '2026-12-31'
    })
    expect(report.candidates).toHaveLength(1)
    expect(report.candidates[0].decision).toBe('review')
    expect(report.candidates[0].reasons[0]).toContain('otomatik eşleştirme yapılmadı')
  })

  it('proposes an unambiguous recurring occurrence and preserves its stable source key', () => {
    const report = buildPaymentCommitmentMigrationReport({
      accounts: [bank, card], obligations: [], statements: [], debts: [], transactions: [],
      recurringTemplates: [recurring], fromDate: '2026-12-01', throughDate: '2026-12-31'
    })
    expect(report.candidates).toMatchObject([{
      sourceKey: 'recurring:rent-template:2026-12-15',
      origin: { kind: 'recurring', templateId: 'rent-template', dueOn: '2026-12-15' },
      decision: 'safe', amountMinorUnits: 100000, dueOn: '2026-12-15'
    }])
  })

  it('keeps debts in review because a single due date is not a verified amortization schedule', () => {
    const debt = {
      ...metadata, id: 'debt-1', direction: 'payable' as const, title: 'Kredi', counterparty: 'Banka',
      principal: { minorUnits: 500000, currency: 'TRY' }, originTransactionId: 'origin',
      outstandingPrincipalMinorUnits: 400000, openedOn: '2026-01-01', dueOn: '2026-12-31',
      annualInterestBasisPoints: 3000, totalFeeMinorUnits: 0, status: 'active' as const,
      repayments: [], note: null
    }
    const report = buildPaymentCommitmentMigrationReport({
      accounts: [bank, card], obligations: [], statements: [], debts: [debt], transactions: [],
      recurringTemplates: [], fromDate: '2026-12-01', throughDate: '2026-12-31'
    })
    expect(report.candidates[0].decision).toBe('review')
    expect(report.candidates[0].reasons[0]).toContain('gerçek taksit planı')
  })

  it('excludes an occurrence that already exists and reports the deterministic source key', () => {
    const existing: FinancialObligation = {
      ...metadata, id: 'existing-recurring', title: 'Kira', amount: { minorUnits: 100000, currency: 'TRY' },
      dueOn: '2026-12-15', accountId: 'bank', status: 'pending', note: null,
      origin: { kind: 'recurring', templateId: 'rent-template', dueOn: '2026-12-15' },
      sourceKey: 'recurring:rent-template:2026-12-15'
    }
    const report = buildPaymentCommitmentMigrationReport({
      accounts: [bank, card], obligations: [existing], statements: [], debts: [], transactions: [],
      recurringTemplates: [recurring], fromDate: '2026-12-01', throughDate: '2026-12-31'
    })
    expect(report.candidates[0].decision).toBe('excluded')
    expect(report.candidates[0].sourceKey).toBe(existing.sourceKey)
    expect(report.summary.excluded).toBe(1)
  })

  it('reports legacy manually paid obligations without inventing transaction evidence', () => {
    const report = buildPaymentCommitmentMigrationReport({
      accounts: [bank, card], obligations: [{ ...manual, status: 'paid' }], statements: [], debts: [],
      transactions: [], recurringTemplates: [], fromDate: '2026-12-01', throughDate: '2026-12-31'
    })
    expect(report.sourceCounts.legacyManualPaid).toBe(1)
  })

  it('reports account references with missing or incompatible currency', () => {
    const report = buildPaymentCommitmentMigrationReport({
      accounts: [bank], obligations: [], statements: [statement], debts: [], transactions: [],
      recurringTemplates: [], fromDate: '2026-12-01', throughDate: '2026-12-31'
    })
    expect(report.missingAccountReferences).toContain('statement:statement-1:card')
    expect(report.candidates[0].decision).toBe('review')
  })

  it('reports missing statement transfer references instead of silently discarding them', () => {
    const report = buildPaymentCommitmentMigrationReport({
      accounts: [bank, card], obligations: [], statements: [{ ...statement, payments: [{ ...statement.payments[0], transactionId: 'missing-transfer' }] }],
      debts: [], transactions: [], recurringTemplates: [], fromDate: '2026-12-01', throughDate: '2026-12-31'
    })
    expect(report.missingTransactionReferences).toContain('statement:statement-1:missing-transfer')
    expect(report.candidates[0].decision).toBe('review')
  })
})
