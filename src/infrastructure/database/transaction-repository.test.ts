import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { closeDatabaseForTests, getDatabase } from './db'
import type { FinancialAccount } from '../../domain/account'
import { IndexedDbTransactionRepository } from './transaction-repository'
import { orderPendingMutations } from '../sync/indexeddb-sync-outbox'
import type { FinancialTransaction } from '../../domain/transaction'
import { createSystemCategories } from '../../domain/category'

const systemCategories = createSystemCategories()

const sample: FinancialTransaction = {
  id: '7f4e5f8c-6f7c-4a7a-9b0c-123456789abc',
  created_at: '2026-12-09T10:00:00.000Z', updated_at: '2026-12-09T10:00:00.000Z',
  deleted_at: null, owner_id: null, kind: 'expense',
  amount: { minorUnits: 1250, currency: 'TRY' }, title: 'Test harcaması',
  categoryId: null, accountId: 'account-local', destinationAccountId: null,
  occurredAt: '2026-12-09T10:00:00.000Z', note: null
}

afterAll(async () => closeDatabaseForTests())

describe('IndexedDbTransactionRepository', () => {
  beforeEach(async () => {
    await closeDatabaseForTests()
    const db = await getDatabase()
    const tx = db.transaction(['accounts','categories','transactions','syncOutbox'], 'readwrite')
    await tx.objectStore('accounts').clear()
    await tx.objectStore('categories').clear()
    await tx.objectStore('transactions').clear()
    await tx.objectStore('syncOutbox').clear()
    await tx.done
    for (const category of systemCategories) await db.put('categories', category)
  })

  it('persists a transaction when its account exists and matches currency', async () => {
    const db = await getDatabase()
    await db.put('accounts', testAccount('account-local', 'Günlük hesap', 10000))
    const repository = new IndexedDbTransactionRepository()
    await repository.save(sample)
    expect((await repository.findActive()).some(record => record.id === sample.id)).toBe(true)
    const queued = await db.getAll('syncOutbox')
    expect(queued).toHaveLength(1)
    expect(queued[0]).toMatchObject({ recordType: 'transactions', recordId: sample.id, baseUpdatedAt: null })
  })

  it('requires category IDs that exist and match the transaction kind', async () => {
    const db = await getDatabase()
    await db.put('accounts', testAccount('account-local', 'Günlük hesap', 10000))
    const repository = new IndexedDbTransactionRepository()
    const expense = createSystemCategories().find(item => item.kind === 'expense' && item.name === 'Market')!
    const income = createSystemCategories().find(item => item.kind === 'income' && item.name === 'Maaş')!
    await repository.save({ ...sample, categoryId: expense.id })
    await expect(repository.save({ ...sample, id: 'wrong-category-kind', categoryId: income.id })).rejects.toThrow('kategori')
    await expect(repository.save({ ...sample, id: 'legacy-name-not-id', categoryId: 'Market' })).rejects.toThrow('kategori')
    expect(await db.getAll('transactions')).toHaveLength(1)
  })

  it('saves bulk categorization in one transaction with outbox entries', async () => {
    const db = await getDatabase()
    await db.put('accounts', testAccount('account-local', 'Günlük hesap', 10000))
    const category = systemCategories.find(item => item.kind === 'expense' && item.name === 'Market')!
    const repository = new IndexedDbTransactionRepository()
    await repository.saveMany([{ ...sample, id: 'bulk-1' }, { ...sample, id: 'bulk-2', title: 'Market 2', categoryId: category.id }])
    expect((await repository.findActive()).filter(item => item.id.startsWith('bulk-'))).toHaveLength(2)
    expect((await db.getAll('syncOutbox')).filter(item => item.recordType === 'transactions')).toHaveLength(2)
  })

  it('rolls back all bulk categorization when any category is invalid', async () => {
    const db = await getDatabase()
    await db.put('accounts', testAccount('account-local', 'Günlük hesap', 10000))
    const repository = new IndexedDbTransactionRepository()
    await expect(repository.saveMany([
      { ...sample, id: 'bulk-good' },
      { ...sample, id: 'bulk-bad', categoryId: 'not-a-category' }
    ])).rejects.toThrow('kategori')
    expect((await db.getAll('transactions')).filter(item => item.id.startsWith('bulk-'))).toHaveLength(0)
    expect((await db.getAll('syncOutbox')).filter(item => item.recordType === 'transactions')).toHaveLength(0)
  })

  it('updates existing transactions in bulk categorization instead of attempting duplicate inserts', async () => {
    const db = await getDatabase()
    await db.put('accounts', testAccount('account-local', 'Günlük hesap', 10000))
    await db.put('transactions', sample)
    const repository = new IndexedDbTransactionRepository()
    const edited = { ...sample, title: 'Düzenlenmiş market', updated_at: '2026-12-09T12:00:00.000Z' }
    await repository.saveMany([edited])
    expect(await db.get('transactions', sample.id)).toMatchObject({ title: 'Düzenlenmiş market' })
  })

  it('chains queued edits to the exact prior local version', async () => {
    const db = await getDatabase()
    await db.put('accounts', testAccount('account-local', 'Günlük hesap', 10000))
    const repository = new IndexedDbTransactionRepository()
    await repository.save(sample)
    const edited = { ...sample, amount: { minorUnits: 2500, currency: 'TRY' as const }, updated_at: '2026-12-09T12:00:00.000Z' }
    await repository.save(edited)
    const queue = orderPendingMutations((await db.getAll('syncOutbox')).filter(item => item.recordId === sample.id))
    expect(queue).toHaveLength(2)
    expect(queue[0].baseUpdatedAt).toBeNull()
    expect(queue[1].baseUpdatedAt).toBe(sample.updated_at)
  })

  it('rejects a missing or currency-mismatched account', async () => {
    const repository = new IndexedDbTransactionRepository()
    await expect(repository.save(sample)).rejects.toThrow(/hesabı bulunamadı/)
    const db = await getDatabase()
    await db.put('accounts', { ...testAccount('account-local', 'Dolar hesabı', 10000), openingBalance: { minorUnits: 10000, currency: 'USD' } })
    await expect(repository.save(sample)).rejects.toThrow(/para birimleri eşleşmiyor/)
    expect(await db.getAll('transactions')).toHaveLength(0)
  })

  it('saves a group of goal transfers atomically when the source has enough balance', async () => {
    const db = await getDatabase()
    await db.put('accounts', testAccount('allocation-source', 'Maaş hesabı', 100000))
    await db.put('accounts', testAccount('allocation-emergency', 'Acil durum', 0))
    await db.put('accounts', testAccount('allocation-investment', 'Yatırım', 0))
    const repository = new IndexedDbTransactionRepository()
    await repository.saveTransfers([
      transfer('allocation-transfer-1', 20000, 'allocation-emergency'),
      transfer('allocation-transfer-2', 30000, 'allocation-investment')
    ])
    expect((await repository.findActive()).filter(item => item.id.startsWith('allocation-transfer-'))).toHaveLength(2)
  })

  it('rejects an allocation batch that exceeds source balance without saving any transfer', async () => {
    const db = await getDatabase()
    await db.put('accounts', testAccount('allocation-small-source', 'Küçük hesap', 1000))
    await db.put('accounts', testAccount('allocation-small-target', 'Hedef', 0))
    const repository = new IndexedDbTransactionRepository()
    const first = { ...transfer('allocation-overflow-1', 600, 'allocation-small-target'), accountId: 'allocation-small-source' }
    const second = { ...transfer('allocation-overflow-2', 600, 'allocation-small-target'), accountId: 'allocation-small-source' }
    await expect(repository.saveTransfers([first, second])).rejects.toThrow(/enough available balance/i)
    expect((await repository.findActive()).filter(item => item.id.startsWith('allocation-overflow-'))).toHaveLength(0)
  })


  it('prevents generic save and bulk edit from stripping an existing asset-trade link', async () => {
    const db = await getDatabase()
    await db.put('accounts', testAccount('account-local', 'Günlük hesap', 10000))
    const linked: FinancialTransaction = {
      ...sample,
      assetTradeAllocation: {
        tradeId: 'trade-protected', holdingId: 'holding-protected', side: 'buy', role: 'principal',
        quantityScaled: 1_000_000, grossMinorUnits: sample.amount.minorUnits, feeMinorUnits: 0
      }
    }
    await db.put('transactions', linked)
    const repository = new IndexedDbTransactionRepository()
    const stripped = { ...linked, assetTradeAllocation: undefined, title: 'Bağlantıyı koparmaya çalış' }
    await expect(repository.save(stripped)).rejects.toThrow(/varlık işlem hareketleri genel düzenleme/)
    await expect(repository.saveMany([stripped])).rejects.toThrow(/varlık işlem hareketleri toplu düzenleme/)
    expect(await db.get('transactions', linked.id)).toEqual(linked)
  })

  it('soft-deletes without physically removing the record', async () => {
    const db = await getDatabase()
    await db.put('transactions', sample)
    const repository = new IndexedDbTransactionRepository()
    await repository.softDelete(sample.id, new Date('2026-12-09T11:00:00.000Z'))
    expect(await repository.findById(sample.id)).toMatchObject({ id: sample.id, deleted_at: '2026-12-09T11:00:00.000Z' })
    expect((await repository.findActive()).some(record => record.id === sample.id)).toBe(false)
  })
})

const testAccount = (id: string, name: string, opening: number): FinancialAccount => ({
  id, created_at: '2026-12-09T10:00:00.000Z', updated_at: '2026-12-09T10:00:00.000Z',
  deleted_at: null, owner_id: null, name, type: 'bank',
  openingBalance: { minorUnits: opening, currency: 'TRY' }, institution: null
})

const transfer = (id: string, amount: number, destinationAccountId: string): FinancialTransaction => ({
  id, created_at: '2026-12-10T10:00:00.000Z', updated_at: '2026-12-10T10:00:00.000Z',
  deleted_at: null, owner_id: null, kind: 'transfer',
  amount: { minorUnits: amount, currency: 'TRY' }, title: 'Sermaye aktarımı',
  categoryId: null, accountId: 'allocation-source', destinationAccountId,
  occurredAt: '2026-12-10T10:00:00.000Z', note: null
})
