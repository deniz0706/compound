import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { newRecordMetadata } from '../../domain/record'
import { createInstallmentPlan } from '../../domain/installment-plan'
import type { FinancialAccount } from '../../domain/account'
import type { FinancialTransaction } from '../../domain/transaction'
import { closeDatabaseForTests, getDatabase } from './db'
import { IndexedDbInstallmentReconciliationRepository } from './installment-reconciliation-repository'

const card: FinancialAccount = {
  ...newRecordMetadata(new Date('2026-10-01T00:00:00.000Z')),
  name: 'Kart', type: 'credit', openingBalance: { minorUnits: 0, currency: 'TRY' },
  institution: null, statementClosingDay: 15, paymentDueDay: 25, minimumPaymentPercent: 20
}
const bank: FinancialAccount = {
  ...newRecordMetadata(new Date('2026-10-01T00:00:00.000Z')),
  name: 'Banka', type: 'bank', openingBalance: { minorUnits: 100000, currency: 'TRY' }, institution: null
}
const purchase: FinancialTransaction = {
  ...newRecordMetadata(new Date('2026-10-02T10:00:00.000Z')),
  kind: 'expense', amount: { minorUnits: 9000, currency: 'TRY' }, title: 'Telefon',
  categoryId: null, accountId: card.id, destinationAccountId: null,
  occurredAt: '2026-10-02T10:00:00.000Z', note: null,
  installmentPlan: createInstallmentPlan(9000, 3, '2026-11-01')
}
const payment: FinancialTransaction = {
  ...newRecordMetadata(new Date('2026-12-10T10:00:00.000Z')),
  kind: 'transfer', amount: { minorUnits: 5000, currency: 'TRY' }, title: 'Kart ödemesi',
  categoryId: null, accountId: bank.id, destinationAccountId: card.id,
  occurredAt: '2026-12-10T10:00:00.000Z', note: null
}

describe('IndexedDbInstallmentReconciliationRepository', () => {
  afterAll(async () => closeDatabaseForTests())
  beforeEach(async () => {
    await closeDatabaseForTests()
    const db = await getDatabase()
    const tx = db.transaction(['accounts', 'transactions', 'syncOutbox'], 'readwrite')
    for (const name of ['accounts', 'transactions', 'syncOutbox'] as const) await tx.objectStore(name).clear()
    await tx.done
    await db.put('accounts', card)
    await db.put('accounts', bank)
    await db.put('transactions', purchase)
    await db.put('transactions', payment)
  })

  it('matches a real card repayment to oldest due installments and supports partial amounts', async () => {
    const db = await getDatabase()
    const repository = new IndexedDbInstallmentReconciliationRepository()
    const result = await repository.reconcilePayment(payment.id)
    expect(result).toEqual({ allocatedMinorUnits: 5000, installmentCount: 2 })
    const saved = await db.get('transactions', purchase.id)
    expect(saved?.installmentPlan?.installments.map(item => ({ status: item.status, paid: (item.payments ?? []).reduce((sum, row) => sum + row.amountMinorUnits, 0) }))).toEqual([
      { status: 'paid', paid: 3000 },
      { status: 'pending', paid: 2000 },
      { status: 'pending', paid: 0 }
    ])
    expect(await db.getAll('transactions')).toHaveLength(2)
    expect((await db.getAll('syncOutbox')).filter(item => item.recordType === 'transactions')).toHaveLength(1)
  })

  it('merges a repeated partial allocation instead of duplicating the transfer reference', async () => {
    const db = await getDatabase()
    const largerPlan = createInstallmentPlan(15000, 3, '2026-11-01')
    largerPlan.installments[0].payments = [{
      transactionId: payment.id,
      amountMinorUnits: 1000,
      paidAt: payment.occurredAt
    }]
    await db.put('transactions', { ...purchase, amount: { minorUnits: 15000, currency: 'TRY' }, installmentPlan: largerPlan })
    const repository = new IndexedDbInstallmentReconciliationRepository()
    expect(await repository.reconcilePayment(payment.id)).toEqual({ allocatedMinorUnits: 4000, installmentCount: 1 })
    const saved = await db.get('transactions', purchase.id)
    expect(saved?.installmentPlan?.installments[0].payments).toEqual([{
      transactionId: payment.id,
      amountMinorUnits: 5000,
      paidAt: payment.occurredAt
    }])
    expect(saved?.installmentPlan?.installments[0].status).toBe('paid')
  })

  it('is idempotent when the same transfer is reconciled again', async () => {
    const repository = new IndexedDbInstallmentReconciliationRepository()
    await repository.reconcilePayment(payment.id)
    expect(await repository.reconcilePayment(payment.id)).toEqual({ allocatedMinorUnits: 0, installmentCount: 0 })
  })

  it('does not match installments that are not yet due on the repayment date', async () => {
    const db = await getDatabase()
    await db.put('transactions', { ...purchase, installmentPlan: createInstallmentPlan(9000, 3, '2027-01-01') })
    const repository = new IndexedDbInstallmentReconciliationRepository()
    expect(await repository.reconcilePayment(payment.id)).toEqual({ allocatedMinorUnits: 0, installmentCount: 0 })
  })

  it('rejects transfers that do not repay an active card from a matching non-credit account', async () => {
    const db = await getDatabase()
    await db.put('transactions', { ...payment, destinationAccountId: bank.id })
    const repository = new IndexedDbInstallmentReconciliationRepository()
    await expect(repository.reconcilePayment(payment.id)).rejects.toThrow()
  })

  it('can undo a match without changing or deleting the original transfer', async () => {
    const db = await getDatabase()
    const repository = new IndexedDbInstallmentReconciliationRepository()
    await repository.reconcilePayment(payment.id)
    expect(await repository.unreconcilePayment(payment.id)).toBe(1)
    const saved = await db.get('transactions', purchase.id)
    expect(saved?.installmentPlan?.installments.every(item => item.status === 'pending' && (item.payments ?? []).length === 0)).toBe(true)
    expect(await db.get('transactions', payment.id)).toEqual(payment)
  })
})
