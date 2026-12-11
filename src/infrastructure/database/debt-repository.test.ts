import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { newRecordMetadata } from '../../domain/record'
import type { FinancialAccount } from '../../domain/account'
import type { FinancialDebt } from '../../domain/debt'
import type { FinancialTransaction } from '../../domain/transaction'
import { closeDatabaseForTests, getDatabase } from './db'
import { IndexedDbDebtRepository } from './debt-repository'

const account: FinancialAccount = {
  ...newRecordMetadata(new Date('2026-01-01T00:00:00.000Z')),
  id: 'bank-1', name: 'Banka', type: 'bank',
  openingBalance: { minorUnits: 100000, currency: 'TRY' }, institution: null
}
const debt: FinancialDebt = {
  ...newRecordMetadata(new Date('2026-01-01T00:00:00.000Z')),
  id: 'debt-1', direction: 'payable', title: 'İhtiyaç kredisi', counterparty: 'Banka',
  principal: { minorUnits: 10000, currency: 'TRY' }, originTransactionId: 'origin-1',
  outstandingPrincipalMinorUnits: 7000, openedOn: '2026-01-01', dueOn: '2027-01-01',
  annualInterestBasisPoints: 2500, totalFeeMinorUnits: 0, status: 'active', note: null,
  repayments: [{ transactionId: 'repayment-1', amount: { minorUnits: 3500, currency: 'TRY' }, paidOn: '2026-02-01', principalMinorUnits: 3000, interestMinorUnits: 500, feeMinorUnits: 0 }]
}
const origin: FinancialTransaction = {
  ...newRecordMetadata(new Date('2026-01-01T12:00:00.000Z')),
  id: 'origin-1', kind: 'income', amount: { minorUnits: 10000, currency: 'TRY' },
  title: 'Kredi kullanımı', categoryId: null, accountId: 'bank-1', destinationAccountId: null,
  occurredAt: '2026-01-01T12:00:00.000Z', note: null,
  debtAllocation: { debtId: 'debt-1', stage: 'origination', direction: 'payable', principalMinorUnits: 10000, interestMinorUnits: 0, feeMinorUnits: 0 }
}
const repayment: FinancialTransaction = {
  ...newRecordMetadata(new Date('2026-02-01T12:00:00.000Z')),
  id: 'repayment-1', kind: 'expense', amount: { minorUnits: 3500, currency: 'TRY' },
  title: 'Kredi taksidi', categoryId: null, accountId: 'bank-1', destinationAccountId: null,
  occurredAt: '2026-02-01T12:00:00.000Z', note: null,
  debtAllocation: { debtId: 'debt-1', stage: 'repayment', direction: 'payable', principalMinorUnits: 3000, interestMinorUnits: 500, feeMinorUnits: 0 }
}

afterAll(async () => closeDatabaseForTests())

describe('IndexedDbDebtRepository', () => {
  beforeEach(async () => {
    await closeDatabaseForTests()
    const db = await getDatabase()
    const tx = db.transaction(['accounts', 'transactions', 'debts', 'syncOutbox'], 'readwrite')
    await tx.objectStore('accounts').clear()
    await tx.objectStore('transactions').clear()
    await tx.objectStore('debts').clear()
    await tx.objectStore('syncOutbox').clear()
    await tx.objectStore('accounts').put(account)
    await tx.done
  })

  it('creates a debt and its origination movement atomically', async () => {
    const repository = new IndexedDbDebtRepository()
    await repository.createWithOrigination(debt, origin)
    const db = await getDatabase()
    expect(await db.get('debts', debt.id)).toMatchObject({ originTransactionId: origin.id })
    expect(await db.get('transactions', origin.id)).toMatchObject({ debtAllocation: { stage: 'origination' } })
    expect(await db.getAll('syncOutbox')).toHaveLength(2)
  })

  it('posts a repayment and updates the debt in one local transaction', async () => {
    const repository = new IndexedDbDebtRepository()
    const initialDebt = { ...debt, outstandingPrincipalMinorUnits: 10000, repayments: [] }
    await repository.createWithOrigination(initialDebt, origin)
    await repository.saveWithRepayment(debt, debt.repayments[0], repayment)
    const db = await getDatabase()
    expect(await db.get('debts', debt.id)).toMatchObject({ outstandingPrincipalMinorUnits: 7000, repayments: [{ transactionId: repayment.id }] })
    expect(await db.get('transactions', repayment.id)).toMatchObject({ debtAllocation: { principalMinorUnits: 3000, interestMinorUnits: 500 } })
    expect(await db.getAll('syncOutbox')).toHaveLength(4)
  })

  it('rejects an origination movement that does not reconcile to principal', async () => {
    const repository = new IndexedDbDebtRepository()
    await expect(repository.createWithOrigination(debt, { ...origin, amount: { minorUnits: 9000, currency: 'TRY' } })).rejects.toThrow()
    const db = await getDatabase()
    expect(await db.getAll('debts')).toHaveLength(0)
    expect(await db.getAll('transactions')).toHaveLength(0)
  })
})
