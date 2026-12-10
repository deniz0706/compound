import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { closeDatabaseForTests, getDatabase } from './db'
import { IndexedDbAccountRepository } from './account-repository'
import type { FinancialAccount } from '../../domain/account'

const account: FinancialAccount = {
  id: 'b3b3f48d-4a2f-4f12-8d71-123456789abc',
  created_at: '2026-12-09T10:00:00.000Z', updated_at: '2026-12-09T10:00:00.000Z',
  deleted_at: null, owner_id: null, name: 'Nakit', type: 'cash',
  openingBalance: { minorUnits: 250000, currency: 'TRY' }, institution: null
}

afterAll(async () => closeDatabaseForTests())

describe('IndexedDbAccountRepository', () => {
  beforeEach(async () => {
    await closeDatabaseForTests()
    const db = await getDatabase()
    const tx = db.transaction(['accounts','transactions','obligations','capitalGoals','recurringTransactions','cardStatements','syncOutbox'], 'readwrite')
    for (const name of ['accounts','transactions','obligations','capitalGoals','recurringTransactions','cardStatements','syncOutbox'] as const) await tx.objectStore(name).clear()
    await tx.done
  })

  it('saves and lists active accounts', async () => {
    const repository = new IndexedDbAccountRepository()
    await repository.save(account)
    expect(await repository.findActive()).toContainEqual(account)
    const db = await getDatabase()
    expect(await db.getAll('syncOutbox')).toHaveLength(1)
  })

  it('soft deletes an unreferenced account', async () => {
    const repository = new IndexedDbAccountRepository()
    await repository.save(account)
    await repository.softDelete(account.id, new Date('2026-12-09T11:00:00.000Z'))
    expect(await repository.findActive()).toHaveLength(0)
    const db = await getDatabase()
    expect(await db.getAll('syncOutbox')).toHaveLength(2)
  })

  it('blocks deletion while an active obligation references the account', async () => {
    const db = await getDatabase()
    await db.put('accounts', account)
    await db.put('obligations', {
      id: 'obligation-linked', created_at: account.created_at, updated_at: account.updated_at,
      deleted_at: null, owner_id: null, title: 'Kira', amount: { minorUnits: 1000, currency: 'TRY' },
      dueOn: '2026-12-15', accountId: account.id, status: 'pending', note: null
    })
    const repository = new IndexedDbAccountRepository()
    await expect(repository.softDelete(account.id)).rejects.toThrow(/aktif finansal kayıtlara bağlı/)
    expect((await db.get('accounts', account.id))?.deleted_at).toBeNull()
  })

  it('blocks deletion while an active card statement references the account', async () => {
    const db = await getDatabase()
    const card = { ...account, id: 'linked-card', name: 'Kart', type: 'credit' as const, statementClosingDay: 15, paymentDueDay: 25, minimumPaymentPercent: 20 }
    await db.put('accounts', card)
    await db.put('cardStatements', {
      id: 'statement-linked', created_at: account.created_at, updated_at: account.updated_at,
      deleted_at: null, owner_id: null, accountId: card.id, currency: 'TRY',
      closingDate: '2026-12-15', paymentDueDate: '2027-01-05',
      statementBalanceMinorUnits: 10000, actualMinimumPaymentMinorUnits: 2000, payments: []
    })
    const repository = new IndexedDbAccountRepository()
    await expect(repository.softDelete(card.id)).rejects.toThrow(/aktif finansal kayıtlara bağlı/)
    expect((await db.get('accounts', card.id))?.deleted_at).toBeNull()
  })

  it('tombstones linked card statements during permanent account deletion', async () => {
    const db = await getDatabase()
    const card = { ...account, id: 'permanent-card', name: 'Kart', type: 'credit' as const, statementClosingDay: 15, paymentDueDay: 25, minimumPaymentPercent: 20 }
    await db.put('accounts', card)
    await db.put('cardStatements', {
      id: 'statement-to-tombstone', created_at: account.created_at, updated_at: account.updated_at,
      deleted_at: null, owner_id: null, accountId: card.id, currency: 'TRY',
      closingDate: '2026-12-15', paymentDueDate: '2027-01-05',
      statementBalanceMinorUnits: 10000, actualMinimumPaymentMinorUnits: 2000, payments: []
    })
    await new IndexedDbAccountRepository().deletePermanently(card.id)
    expect((await db.get('cardStatements', 'statement-to-tombstone'))?.deleted_at).not.toBeNull()
  })

  it('permanently deletes an account and tombstones linked transactions', async () => {
    const db = await getDatabase()
    await db.put('accounts', account)
    const transaction = {
      id: 'linked-transaction', created_at: account.created_at, updated_at: account.updated_at,
      deleted_at: null, owner_id: null, kind: 'expense', amount: { minorUnits: 5000, currency: 'TRY' },
      title: 'Market', categoryId: null, accountId: account.id, destinationAccountId: null,
      occurredAt: account.created_at, note: null
    }
    await db.put('transactions', transaction as never)
    const repository = new IndexedDbAccountRepository()
    await repository.deletePermanently(account.id, new Date('2026-12-10T11:00:00.000Z'))
    expect((await db.get('accounts', account.id))?.deleted_at).not.toBeNull()
    expect((await db.get('transactions', transaction.id))?.deleted_at).not.toBeNull()
    expect(await repository.findActive()).toHaveLength(0)
    expect((await db.getAll('syncOutbox')).length).toBeGreaterThanOrEqual(2)
  })
})
