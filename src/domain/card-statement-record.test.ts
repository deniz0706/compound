import { describe, expect, it } from 'vitest'
import { getCardStatementPaidMinorUnits, getCardStatementRemainingMinorUnits, getCardStatementMinimumDueRemainingMinorUnits, validateCardStatementRecord, type CardStatementRecord } from './card-statement-record'
import { newRecordMetadata } from './record'

const statement: CardStatementRecord = {
  ...newRecordMetadata(new Date('2026-12-01T00:00:00.000Z')),
  accountId: 'card-1', currency: 'TRY', closingDate: '2026-12-15', paymentDueDate: '2027-01-05',
  statementBalanceMinorUnits: 100000, actualMinimumPaymentMinorUnits: 20000,
  payments: [{ transactionId: 'payment-1', amountMinorUnits: 30000, paidAt: '2026-12-20T10:00:00.000Z' }]
}

describe('bank-confirmed card statement records', () => {
  it('calculates reconciled and remaining statement amounts', () => {
    expect(getCardStatementPaidMinorUnits(statement)).toBe(30000)
    expect(getCardStatementRemainingMinorUnits(statement)).toBe(70000)
    expect(getCardStatementMinimumDueRemainingMinorUnits(statement)).toBe(0)
    expect(getCardStatementMinimumDueRemainingMinorUnits({ ...statement, payments: [{ transactionId: 'partial', amountMinorUnits: 5000, paidAt: '2026-12-20T10:00:00.000Z' }] })).toBe(15000)
  })

  it('accepts a valid statement and rejects a minimum due above the statement balance', () => {
    expect(() => validateCardStatementRecord(statement)).not.toThrow()
    expect(() => validateCardStatementRecord({ ...statement, actualMinimumPaymentMinorUnits: 100001 })).toThrow()
  })

  it('rejects duplicate payment references and over-reconciliation', () => {
    expect(() => validateCardStatementRecord({ ...statement, payments: [...statement.payments, ...statement.payments] })).toThrow()
    expect(() => validateCardStatementRecord({ ...statement, payments: [{ transactionId: 'too-much', amountMinorUnits: 100001, paidAt: '2026-12-20T10:00:00.000Z' }] })).toThrow()
  })

  it('validates other card debts as components already included in the bank statement total', () => {
    const withOtherDebts = {
      ...statement,
      otherDebtItems: [
        { id: 'fee-1', title: 'Kart aidatı', kind: 'fee' as const, amountMinorUnits: 2500 },
        { id: 'cash-1', title: 'Nakit avans faizi', kind: 'interest' as const, amountMinorUnits: 1500 }
      ]
    }
    expect(() => validateCardStatementRecord(withOtherDebts)).not.toThrow()
    expect(() => validateCardStatementRecord({ ...withOtherDebts, otherDebtItems: [...withOtherDebts.otherDebtItems, { id: 'fee-2', title: 'Ek ücret', kind: 'fee' as const, amountMinorUnits: 100000 }] })).toThrow('ekstre borcunu aşamaz')
    expect(() => validateCardStatementRecord({ ...withOtherDebts, otherDebtItems: [withOtherDebts.otherDebtItems[0], { ...withOtherDebts.otherDebtItems[0] }] })).toThrow()
  })

  it('rejects invalid calendar dates and negative balances', () => {
    expect(() => validateCardStatementRecord({ ...statement, closingDate: '2026-02-30' })).toThrow()
    expect(() => validateCardStatementRecord({ ...statement, statementBalanceMinorUnits: -1 })).toThrow()
  })
})
