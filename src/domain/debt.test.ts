import { describe, expect, it } from 'vitest'
import type { FinancialTransaction } from './transaction'
import { calculateDebtInterestAccrued, calculateDebtNetWorthEffect, validateDebt, validateDebtOriginationTransaction, validateDebtRepaymentTransaction, type FinancialDebt } from './debt'

const base: FinancialDebt = {
  id: 'debt-1', created_at: '2026-12-11T00:00:00.000Z', updated_at: '2026-12-11T00:00:00.000Z',
  deleted_at: null, owner_id: null, direction: 'payable', title: 'İhtiyaç kredisi', counterparty: 'Banka',
  principal: { minorUnits: 100000, currency: 'TRY' }, originTransactionId: 'tx-origin', outstandingPrincipalMinorUnits: 70000,
  openedOn: '2026-01-01', dueOn: '2027-01-01', annualInterestBasisPoints: 2500, totalFeeMinorUnits: 0,
  status: 'active', note: null,
  repayments: [{ transactionId: 'tx-1', amount: { minorUnits: 30000, currency: 'TRY' }, paidOn: '2026-06-01', principalMinorUnits: 30000, interestMinorUnits: 0, feeMinorUnits: 0 }]
}

describe('general debts', () => {
  it('validates principal, repayment allocation and outstanding principal', () => {
    expect(() => validateDebt(base)).not.toThrow()
    expect(() => validateDebt({ ...base, outstandingPrincipalMinorUnits: 60000 })).toThrow()
    expect(() => validateDebt({ ...base, repayments: [{ ...base.repayments[0], paidOn: '2025-12-31' }] })).toThrow()
    expect(() => validateDebt({ ...base, repayments: [...base.repayments, base.repayments[0]] })).toThrow()
  })
  it('estimates simple interest from opening or the latest repayment date', () => {
    expect(calculateDebtInterestAccrued(base, '2026-07-01')).toEqual({ minorUnits: 1438, currency: 'TRY' })
    const afterRepayment = { ...base, repayments: [...base.repayments, { transactionId: 'tx-2', amount: { minorUnits: 10000, currency: 'TRY' }, paidOn: '2026-06-15', principalMinorUnits: 10000, interestMinorUnits: 0, feeMinorUnits: 0 }], outstandingPrincipalMinorUnits: 60000 }
    expect(calculateDebtInterestAccrued(afterRepayment, '2026-06-16')).toEqual({ minorUnits: 41, currency: 'TRY' })
    expect(calculateDebtInterestAccrued(base, '2026-06-01')).toEqual({ minorUnits: 0, currency: 'TRY' })
    expect(() => calculateDebtInterestAccrued(base, '2026-02-30')).toThrow()
    expect(calculateDebtInterestAccrued({ ...base, annualInterestBasisPoints: null }, '2026-07-01')).toEqual({ minorUnits: 0, currency: 'TRY' })
  })
  it('separates liabilities and receivables in net worth by currency', () => {
    const receivable = { ...base, id: 'lent', direction: 'receivable' as const }
    expect(calculateDebtNetWorthEffect([base, receivable], 'TRY')).toBe(0)
    expect(calculateDebtNetWorthEffect([base], 'USD')).toBe(0)
    expect(calculateDebtNetWorthEffect([base], 'TRY')).toBe(-70000)
  })
  it('requires the exact cash movement when a debt is originated', () => {
    const origin: FinancialTransaction = {
      id: 'tx-origin', created_at: '2026-01-01T12:00:00.000Z', updated_at: '2026-01-01T12:00:00.000Z',
      deleted_at: null, owner_id: null, kind: 'income', amount: { minorUnits: 100000, currency: 'TRY' },
      title: 'Kredi kullanımı', categoryId: null, accountId: 'bank-1', destinationAccountId: null,
      occurredAt: '2026-01-01T12:00:00.000Z', note: null,
      debtAllocation: { debtId: 'debt-1', stage: 'origination', direction: 'payable', principalMinorUnits: 100000, interestMinorUnits: 0, feeMinorUnits: 0 }
    }
    expect(() => validateDebtOriginationTransaction(base, origin)).not.toThrow()
    expect(() => validateDebtOriginationTransaction(base, { ...origin, amount: { minorUnits: 90000, currency: 'TRY' } })).toThrow()
  })
  it('requires repayment ledger direction and sufficient linked amount', () => {
    const ledger: FinancialTransaction = {
      id: 'tx-1', created_at: '2026-06-01T12:00:00.000Z', updated_at: '2026-06-01T12:00:00.000Z',
      deleted_at: null, owner_id: null, kind: 'expense', amount: { minorUnits: 30000, currency: 'TRY' },
      title: 'Kredi ödemesi', categoryId: null, accountId: 'bank-1', destinationAccountId: null,
      occurredAt: '2026-06-01T12:00:00.000Z', note: null, debtAllocation: { debtId: 'debt-1', stage: 'repayment', direction: 'payable', principalMinorUnits: 30000, interestMinorUnits: 0, feeMinorUnits: 0 }
    }
    expect(() => validateDebtRepaymentTransaction(base, base.repayments[0], ledger)).not.toThrow()
    expect(() => validateDebtRepaymentTransaction(base, base.repayments[0], { ...ledger, kind: 'income', debtAllocation: { ...ledger.debtAllocation!, stage: 'repayment', direction: 'receivable' } })).toThrow()
    expect(() => validateDebtRepaymentTransaction(base, base.repayments[0], { ...ledger, amount: { minorUnits: 20000, currency: 'TRY' }, debtAllocation: { ...ledger.debtAllocation!, principalMinorUnits: 20000 } })).toThrow()
    const receivable = { ...base, direction: 'receivable' as const, repayments: [{ ...base.repayments[0], principalMinorUnits: 30000 }] }
    expect(() => validateDebtRepaymentTransaction(receivable, base.repayments[0], { ...ledger, kind: 'income', debtAllocation: { ...ledger.debtAllocation!, direction: 'receivable' } })).not.toThrow()
  })

  it('requires a settled state exactly when principal reaches zero', () => {
    expect(() => validateDebt({ ...base, status: 'settled' })).toThrow()
    expect(() => validateDebt({ ...base, outstandingPrincipalMinorUnits: 0, status: 'settled', repayments: [{ ...base.repayments[0], amount: { minorUnits: 100000, currency: 'TRY' }, principalMinorUnits: 100000 }] })).not.toThrow()
  })

  it('builds a rounded monthly amortization schedule that closes the principal', async () => {
    const { buildDebtAmortizationSchedule } = await import('./debt')
    const schedule = buildDebtAmortizationSchedule(base, 6, '2027-01-31')
    expect(schedule).toHaveLength(6)
    expect(schedule[0].dueOn).toBe('2027-01-31')
    expect(schedule[1].dueOn).toBe('2027-02-28')
    expect(schedule.at(-1)?.remainingPrincipal.minorUnits).toBe(0)
    expect(schedule.reduce((sum, row) => sum + row.principal.minorUnits, 0)).toBe(base.outstandingPrincipalMinorUnits)
    expect(schedule.every(row => row.payment.minorUnits === row.principal.minorUnits + row.interest.minorUnits)).toBe(true)
  })

  it('supports zero-interest schedules and rejects invalid terms', async () => {
    const { buildDebtAmortizationSchedule } = await import('./debt')
    const zeroRate = { ...base, annualInterestBasisPoints: 0 }
    const schedule = buildDebtAmortizationSchedule(zeroRate, 7, '2027-03-15')
    expect(schedule).toHaveLength(7)
    expect(schedule.reduce((sum, row) => sum + row.interest.minorUnits, 0)).toBe(0)
    expect(schedule.at(-1)?.remainingPrincipal.minorUnits).toBe(0)
    expect(() => buildDebtAmortizationSchedule(base, 0, '2027-01-01')).toThrow()
    expect(() => buildDebtAmortizationSchedule(base, 12, '2027-02-30')).toThrow()
  })

})