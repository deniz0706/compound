import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { newRecordMetadata } from '../../domain/record'
import type { FinancialAccount } from '../../domain/account'
import type { FinancialTransaction } from '../../domain/transaction'
import type { CardStatementRecord } from '../../domain/card-statement-record'
import { closeDatabaseForTests, getDatabase } from './db'
import { IndexedDbCardStatementRepository } from './card-statement-repository'

const card: FinancialAccount = {
  ...newRecordMetadata(new Date('2026-12-01T00:00:00.000Z')),
  name: 'Kredi kartı', type: 'credit', openingBalance: { minorUnits: 100000, currency: 'TRY' },
  institution: null, statementClosingDay: 15, paymentDueDay: 25, minimumPaymentPercent: 20
}
const bank: FinancialAccount = {
  ...newRecordMetadata(new Date('2026-12-01T00:00:00.000Z')),
  name: 'Banka', type: 'bank', openingBalance: { minorUnits: 200000, currency: 'TRY' }, institution: null
}
const payment: FinancialTransaction = {
  ...newRecordMetadata(new Date('2026-12-20T10:00:00.000Z')),
  kind: 'transfer', amount: { minorUnits: 30000, currency: 'TRY' }, title: 'Kart ödemesi',
  categoryId: null, accountId: bank.id, destinationAccountId: card.id,
  occurredAt: '2026-12-20T10:00:00.000Z', note: null
}
const statement: CardStatementRecord = {
  ...newRecordMetadata(new Date('2026-12-15T10:00:00.000Z')),
  accountId: card.id, currency: 'TRY', closingDate: '2026-12-15', paymentDueDate: '2027-01-05',
  statementBalanceMinorUnits: 100000, actualMinimumPaymentMinorUnits: 20000, payments: []
}

describe('IndexedDbCardStatementRepository', () => {
  afterAll(async () => closeDatabaseForTests())
  beforeEach(async () => {
    await closeDatabaseForTests()
    const db = await getDatabase()
    const tx = db.transaction(['accounts', 'transactions', 'cardStatements', 'syncOutbox'], 'readwrite')
    for (const name of ['accounts', 'transactions', 'cardStatements', 'syncOutbox'] as const) await tx.objectStore(name).clear()
    await tx.done
    await db.put('accounts', card)
    await db.put('accounts', bank)
    await db.put('transactions', payment)
  })

  it('stores actual statement figures and queues the mutation', async () => {
    const db = await getDatabase()
    const repository = new IndexedDbCardStatementRepository()
    await repository.save(statement)
    expect(await repository.findByAccount(card.id)).toEqual([statement])
    expect((await db.getAll('syncOutbox')).at(-1)).toMatchObject({ recordType: 'cardStatements', recordId: statement.id })
  })

  it('reconciles an existing card repayment without creating another ledger movement', async () => {
    const db = await getDatabase()
    const repository = new IndexedDbCardStatementRepository()
    await repository.save(statement)
    await repository.reconcilePayment(statement.id, payment)
    const saved = (await repository.findByAccount(card.id))[0]
    expect(saved.payments).toEqual([{ transactionId: payment.id, amountMinorUnits: 30000, paidAt: payment.occurredAt }])
    expect(await db.getAll('transactions')).toHaveLength(1)
  })

  it('prevents a repayment from being reconciled twice', async () => {
    const repository = new IndexedDbCardStatementRepository()
    await repository.save(statement)
    await repository.reconcilePayment(statement.id, payment)
    const other = { ...statement, id: 'statement-next', closingDate: '2026-12-16', paymentDueDate: '2027-01-05', statementBalanceMinorUnits: 50000, actualMinimumPaymentMinorUnits: 10000 }
    await repository.save(other)
    await expect(repository.reconcilePayment(other.id, payment)).rejects.toThrow('kullanılabilir tutarı')
  })



  it('splits one repayment transfer across multiple statements without over-allocating it', async () => {
    const repository = new IndexedDbCardStatementRepository()
    await repository.save(statement)
    await repository.reconcilePayment(statement.id, payment, 5000)
    const other = { ...statement, id: 'statement-split', closingDate: '2026-12-16', paymentDueDate: '2027-01-05', statementBalanceMinorUnits: 50000, actualMinimumPaymentMinorUnits: 10000 }
    await repository.save(other)
    await repository.reconcilePayment(other.id, payment, 20000)
    await repository.reconcilePayment(statement.id, payment, 5000)
    const rows = await repository.findByAccount(card.id)
    expect(rows.find(item => item.id === statement.id)?.payments[0].amountMinorUnits).toBe(10000)
    expect(rows.find(item => item.id === other.id)?.payments[0].amountMinorUnits).toBe(20000)
    await expect(repository.reconcilePayment(other.id, payment, 1)).rejects.toThrow('kullanılabilir tutarı')
  })

  it('undoes a statement match without deleting the underlying repayment', async () => {
    const db = await getDatabase()
    const repository = new IndexedDbCardStatementRepository()
    await repository.save(statement)
    await repository.reconcilePayment(statement.id, payment)
    await repository.unreconcilePayment(statement.id, payment.id)
    expect((await repository.findByAccount(card.id))[0].payments).toHaveLength(0)
    expect(await db.get('transactions', payment.id)).toEqual(payment)
  })

  it('rejects payments that exceed the remaining statement balance', async () => {
    const db = await getDatabase()
    await db.put('transactions', { ...payment, amount: { minorUnits: 120000, currency: 'TRY' } })
    const repository = new IndexedDbCardStatementRepository()
    await repository.save(statement)
    await expect(repository.reconcilePayment(statement.id, { ...payment, amount: { minorUnits: 120000, currency: 'TRY' } })).rejects.toThrow('aşıyor')
    expect((await repository.findByAccount(card.id))[0].payments).toHaveLength(0)
  })

  it('rejects non-card and currency-mismatched statement accounts', async () => {
    const repository = new IndexedDbCardStatementRepository()
    await expect(repository.save({ ...statement, accountId: bank.id })).rejects.toThrow('kredi kartı')
    await expect(repository.save({ ...statement, currency: 'USD' })).rejects.toThrow('para birimi')
  })
})
