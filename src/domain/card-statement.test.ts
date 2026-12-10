import { describe, expect, it } from 'vitest'
import { buildCardStatementHistory, buildLatestCardStatement, calculateCardStatementBalance, getLatestClosedCardStatementPeriod } from './card-statement'
import type { FinancialAccount } from './account'
import type { FinancialTransaction } from './transaction'

const card: FinancialAccount = {
  id: 'card-1',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  deleted_at: null,
  owner_id: null,
  name: 'Ana kart',
  type: 'credit',
  openingBalance: { minorUnits: 100000, currency: 'TRY' },
  institution: 'Banka',
  statementClosingDay: 15,
  paymentDueDay: 25,
  minimumPaymentPercent: 20
}

const transaction = (
  id: string,
  kind: FinancialTransaction['kind'],
  amount: number,
  occurredAt: string,
  accountId = 'card-1',
  destinationAccountId: string | null = null
): FinancialTransaction => ({
  id,
  created_at: occurredAt,
  updated_at: occurredAt,
  deleted_at: null,
  owner_id: null,
  kind,
  amount: { minorUnits: amount, currency: 'TRY' },
  title: id,
  categoryId: null,
  accountId,
  destinationAccountId,
  occurredAt,
  note: null
})

describe('credit card statement periods', () => {
  it('uses the current month once the closing day has arrived', () => {
    expect(getLatestClosedCardStatementPeriod(15, 25, new Date('2026-12-15T12:00:00Z'))).toEqual({
      closingDate: '2026-12-15',
      previousClosingDate: '2026-11-15',
      paymentDueDate: '2027-01-25'
    })
  })

  it('uses the previous month before the current closing day', () => {
    expect(getLatestClosedCardStatementPeriod(15, 25, new Date('2026-12-14T12:00:00Z'))).toEqual({
      closingDate: '2026-11-15',
      previousClosingDate: '2026-10-15',
      paymentDueDate: '2026-12-25'
    })
  })

  it('includes posted purchases, refunds and repayments through the close date only', () => {
    const movements = [
      transaction('purchase-before', 'expense', 30000, '2026-12-01T10:00:00Z'),
      transaction('refund', 'income', 5000, '2026-12-10T10:00:00Z'),
      transaction('repayment', 'transfer', 10000, '2026-12-12T10:00:00Z', 'bank-1', 'card-1'),
      transaction('purchase-after', 'expense', 90000, '2026-12-16T10:00:00Z'),
      { ...transaction('deleted', 'expense', 40000, '2026-12-05T10:00:00Z'), deleted_at: '2026-12-20T10:00:00Z' }
    ]
    expect(calculateCardStatementBalance(card, movements, '2026-12-15')).toBe(115000)
  })

  it('builds a statement summary with the minimum due estimate', () => {
    const summary = buildLatestCardStatement(card, [
      transaction('purchase', 'expense', 50000, '2026-12-01T10:00:00Z')
    ], new Date('2026-12-20T12:00:00Z'))
    expect(summary).toEqual({
      accountId: 'card-1',
      currency: 'TRY',
      closingDate: '2026-12-15',
      previousClosingDate: '2026-11-15',
      paymentDueDate: '2027-01-25',
      statementBalanceMinorUnits: 150000,
      minimumPaymentMinorUnits: 30000
    })
  })

  it('builds prior statement cycles from each closing-date ledger snapshot', () => {
    const movements = [
      transaction('november-purchase', 'expense', 20000, '2026-11-20T10:00:00Z'),
      transaction('repayment', 'transfer', 10000, '2026-12-05T10:00:00Z', 'bank-1', 'card-1'),
      transaction('december-purchase', 'expense', 30000, '2026-12-10T10:00:00Z')
    ]
    const history = buildCardStatementHistory(card, movements, 3, new Date('2026-12-20T12:00:00Z'))
    expect(history.map(item => item.closingDate)).toEqual(['2026-12-15', '2026-11-15', '2026-10-15'])
    expect(history.map(item => item.statementBalanceMinorUnits)).toEqual([140000, 100000, 100000])
    expect(history.map(item => item.paymentDueDate)).toEqual(['2027-01-25', '2026-12-25', '2026-11-25'])
  })

  it('does not include statement cycles before the account existed', () => {
    const recentCard = { ...card, created_at: '2026-11-20T10:00:00Z' }
    const history = buildCardStatementHistory(recentCard, [], 6, new Date('2026-12-20T12:00:00Z'))
    expect(history.map(item => item.closingDate)).toEqual(['2026-12-15'])
  })

  it('rejects invalid statement history counts and returns no history without cycle settings', () => {
    expect(() => buildCardStatementHistory(card, [], 0)).toThrow()
    expect(buildCardStatementHistory({ ...card, paymentDueDay: null }, [])).toEqual([])
  })

  it('does not build a statement when cycle settings are missing', () => {
    expect(buildLatestCardStatement({ ...card, statementClosingDay: null }, [], new Date('2026-12-20T12:00:00Z'))).toBeNull()
  })

  it('rejects non-card accounts and invalid closing dates', () => {
    expect(() => calculateCardStatementBalance({ ...card, type: 'bank' }, [], '2026-12-15')).toThrow()
    expect(() => calculateCardStatementBalance(card, [], '2026-02-30')).toThrow()
  })
})
