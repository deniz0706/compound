import { describe, expect, it } from 'vitest'
import { buildPaymentTimeline } from './payment-timeline'
import type { FinancialAccount } from './account'
import type { FinancialObligation } from './obligation'
import type { FinancialDebt } from './debt'
import type { FinancialTransaction } from './transaction'
import type { CardStatementRecord } from './card-statement-record'

const account: FinancialAccount = { id: 'bank', created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', deleted_at: null, owner_id: null, name: 'Banka', type: 'bank', openingBalance: { minorUnits: 100000, currency: 'TRY' }, institution: null }
const obligation: FinancialObligation = { id: 'rent', created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', deleted_at: null, owner_id: null, title: 'Kira', amount: { minorUnits: 10000, currency: 'TRY' }, dueOn: '2026-12-15', accountId: 'bank', status: 'pending', note: null }
const transaction: FinancialTransaction = { id: 'purchase', created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', deleted_at: null, owner_id: null, kind: 'expense', amount: { minorUnits: 30000, currency: 'TRY' }, title: 'Telefon', categoryId: null, accountId: 'card', destinationAccountId: null, occurredAt: '2026-10-01T12:00:00.000Z', note: null, installmentPlan: { count: 3, firstDueOn: '2026-11-01', installments: [
  { dueOn: '2026-11-01', amountMinorUnits: 10000, status: 'paid', paidAt: '2026-11-01T12:00:00.000Z', payments: [{ transactionId: 'p1', amountMinorUnits: 10000, paidAt: '2026-11-01T12:00:00.000Z' }] },
  { dueOn: '2026-12-01', amountMinorUnits: 10000, status: 'pending', paidAt: null, payments: [{ transactionId: 'p2', amountMinorUnits: 4000, paidAt: '2026-12-02T12:00:00.000Z' }] },
  { dueOn: '2027-01-01', amountMinorUnits: 10000, status: 'pending', paidAt: null, payments: [] }
] } }

describe('payment timeline', () => {
  it('merges source types into one chronological view and subtracts matched installment payments', () => {
    const statement: CardStatementRecord = { id: 'statement', created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z', deleted_at: null, owner_id: null, accountId: 'card', currency: 'TRY', closingDate: '2026-11-25', paymentDueDate: '2026-12-20', statementBalanceMinorUnits: 20000, actualMinimumPaymentMinorUnits: 5000, payments: [{ transactionId: 'card-payment', amountMinorUnits: 2000, paidAt: '2026-12-05T12:00:00.000Z' }] }
    const rows = buildPaymentTimeline({ accounts: [account], obligations: [obligation], debts: [], transactions: [transaction], recurring: [], statements: [statement], today: '2026-12-11' })
    expect(rows.map(row => row.kind)).toEqual(['installment', 'obligation', 'card-statement', 'installment'])
    expect(rows.find(row => row.id === 'installment:purchase:1')?.amount.minorUnits).toBe(6000)
    expect(rows.find(row => row.kind === 'card-statement')?.amount.minorUnits).toBe(3000)
  })

  it('does not re-list an installment already marked paid in legacy data', () => {
    const manuallyPaid = {
      ...transaction,
      installmentPlan: {
        count: 2,
        firstDueOn: '2026-11-01',
        installments: [
          { dueOn: '2026-11-01', amountMinorUnits: 15000, status: 'paid' as const, paidAt: '2026-11-01T12:00:00.000Z', payments: [] },
          { dueOn: '2026-12-01', amountMinorUnits: 15000, status: 'pending' as const, paidAt: null, payments: [] }
        ]
      }
    }
    const rows = buildPaymentTimeline({ accounts: [account], obligations: [], debts: [], transactions: [manuallyPaid], recurring: [], statements: [], today: '2026-12-11' })
    expect(rows).toHaveLength(1)
    expect(rows[0].id).toBe('installment:purchase:1')
  })

  it('adds an estimated card due when no bank-reported statement has been saved', () => {
    const card: FinancialAccount = {
      ...account, id: 'card', name: 'Kredi kartı', type: 'credit',
      openingBalance: { minorUnits: 0, currency: 'TRY' },
      statementClosingDay: 5, paymentDueDay: 15, minimumPaymentPercent: 20
    }
    const purchase: FinancialTransaction = {
      ...transaction, id: 'card-purchase', accountId: card.id, installmentPlan: undefined,
      amount: { minorUnits: 50000, currency: 'TRY' }, occurredAt: '2026-12-02T12:00:00.000Z'
    }
    const rows = buildPaymentTimeline({ accounts: [account, card], obligations: [], debts: [], transactions: [purchase], recurring: [], statements: [], today: '2026-12-11' })
    expect(rows).toHaveLength(1)
    expect(rows[0].date).toBe('2027-01-15')
    expect(rows[0].amount.minorUnits).toBe(10000)
    expect(rows[0].subtitle).toContain('Tahmini asgari')
  })

  it('does not duplicate a recurring forecast already represented by a manual obligation', () => {
    const rows = buildPaymentTimeline({ accounts: [account], obligations: [obligation], debts: [], transactions: [], recurring: [{ templateId: 'r', title: 'Kira', kind: 'expense', amount: obligation.amount, accountId: 'bank', destinationAccountId: null, dueOn: obligation.dueOn, frequency: 'monthly' }], statements: [], today: '2026-12-11' })
    expect(rows.filter(row => row.date === obligation.dueOn)).toHaveLength(1)
    const paidRows = buildPaymentTimeline({
      accounts: [account], obligations: [{ ...obligation, status: 'paid' }], debts: [], transactions: [],
      recurring: [{ templateId: 'r', title: 'Kira', kind: 'expense', amount: obligation.amount, accountId: 'bank', destinationAccountId: null, dueOn: obligation.dueOn, frequency: 'monthly' }],
      statements: [], today: '2026-12-11'
    })
    expect(paidRows).toHaveLength(1)
    expect(paidRows[0].status).toBe('paid')
  })

  it('keeps paid and overdue states explicit and excludes cancelled obligations', () => {
    const rows = buildPaymentTimeline({ accounts: [account], obligations: [{ ...obligation, status: 'paid' }, { ...obligation, id: 'cancelled', status: 'cancelled' }], debts: [], transactions: [], recurring: [], statements: [], today: '2026-12-11' })
    expect(rows).toHaveLength(1)
    expect(rows[0].status).toBe('paid')
  })
  it('places debt maturities and completed repayments in the same chronology', () => {
    const debt: FinancialDebt = {
      id: 'loan', created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z', deleted_at: null, owner_id: null,
      direction: 'payable', title: 'İhtiyaç kredisi', counterparty: 'Banka',
      principal: { minorUnits: 50000, currency: 'TRY' }, originTransactionId: 'origin',
      outstandingPrincipalMinorUnits: 30000, openedOn: '2026-01-01', dueOn: '2026-12-25',
      annualInterestBasisPoints: null, totalFeeMinorUnits: 0, status: 'active',
      repayments: [{ transactionId: 'repayment', amount: { minorUnits: 20000, currency: 'TRY' }, paidOn: '2026-11-20', principalMinorUnits: 20000, interestMinorUnits: 0, feeMinorUnits: 0 }],
      note: null
    }
    const rows = buildPaymentTimeline({ accounts: [account], obligations: [], debts: [debt], transactions: [], recurring: [], statements: [], today: '2026-12-11' })
    expect(rows.map(row => row.kind)).toEqual(['debt-repayment', 'debt'])
    expect(rows[1].amount.minorUnits).toBe(30000)
    expect(rows[0].status).toBe('paid')
  })

})
