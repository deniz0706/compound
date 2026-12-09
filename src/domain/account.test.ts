import { describe, expect, it } from 'vitest'
import { calculateAccountBalance, estimateMinimumCardPayment, getNextCardPaymentDate, validateAccount, type FinancialAccount } from './account'
import type { FinancialTransaction } from './transaction'

const account = (type: FinancialAccount['type'], id: string): FinancialAccount => ({
  id,
  created_at: '2026-12-09T10:00:00.000Z',
  updated_at: '2026-12-09T10:00:00.000Z',
  deleted_at: null,
  owner_id: null,
  name: type === 'credit' ? 'Kredi kartı' : 'Vadesiz hesap',
  type,
  openingBalance: { minorUnits: type === 'credit' ? 500000 : 1000000, currency: 'TRY' },
  institution: null
})

const tx = (kind: FinancialTransaction['kind'], accountId: string, destinationAccountId: string | null, amount: number): FinancialTransaction => ({
  id: kind + '-' + accountId + '-' + amount,
  created_at: '2026-12-09T10:00:00.000Z',
  updated_at: '2026-12-09T10:00:00.000Z',
  deleted_at: null,
  owner_id: null,
  kind,
  amount: { minorUnits: amount, currency: 'TRY' },
  title: 'Test hareketi',
  categoryId: null,
  accountId,
  destinationAccountId,
  occurredAt: '2026-12-09T10:00:00.000Z',
  note: null
})

describe('credit card settings', () => {
  it('accepts valid statement settings', () => {
    expect(() => validateAccount({ ...account('credit', 'card'), statementClosingDay: 15, paymentDueDay: 25, minimumPaymentPercent: 20 })).not.toThrow()
  })
  it('rejects invalid statement days and minimum payment percentages', () => {
    expect(() => validateAccount({ ...account('credit', 'card'), statementClosingDay: 29 })).toThrow()
    expect(() => validateAccount({ ...account('credit', 'card'), paymentDueDay: 0 })).toThrow()
    expect(() => validateAccount({ ...account('credit', 'card'), minimumPaymentPercent: 101 })).toThrow()
  })
})

describe('next card payment date', () => {
  it('uses this month before the due day and next month after it', () => {
    expect(getNextCardPaymentDate(25, new Date(2026, 11, 9, 12))).toBe('2026-12-25')
    expect(getNextCardPaymentDate(5, new Date(2026, 11, 9, 12))).toBe('2027-01-05')
  })
})

describe('minimum payment estimate', () => {
  it('rounds up to the next minor unit and handles zero debt', () => {
    expect(estimateMinimumCardPayment(10001, 20)).toBe(2001)
    expect(estimateMinimumCardPayment(0, 20)).toBe(0)
    expect(estimateMinimumCardPayment(10000, null)).toBeNull()
  })
})

describe('account balance conventions', () => {
  it('adds card purchases to the outstanding liability', () => {
    const card = account('credit', 'card')
    expect(calculateAccountBalance(card, [tx('expense', 'card', null, 25000)])).toBe(525000)
  })

  it('reduces card liability when a bank transfer pays the card', () => {
    const card = account('credit', 'card')
    const bank = account('bank', 'bank')
    const payment = tx('transfer', 'bank', 'card', 100000)
    expect(calculateAccountBalance(card, [payment])).toBe(400000)
    expect(calculateAccountBalance(bank, [payment])).toBe(900000)
  })

  it('reduces card liability for refunds and ignores soft-deleted movements', () => {
    const card = account('credit', 'card')
    expect(calculateAccountBalance(card, [tx('income', 'card', null, 20000), { ...tx('expense', 'card', null, 10000), deleted_at: '2026-12-10T00:00:00.000Z' }])).toBe(480000)
  })

  it('does not count movements in another currency', () => {
    const card = account('credit', 'card')
    expect(calculateAccountBalance(card, [{ ...tx('expense', 'card', null, 20000), amount: { minorUnits: 20000, currency: 'USD' } }])).toBe(500000)
  })
})
