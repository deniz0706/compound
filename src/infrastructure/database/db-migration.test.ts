import 'fake-indexeddb/auto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { openDB } from 'idb'
import { closeDatabaseForTests, getDatabase } from './db'

const MIGRATION_DATABASE = 'compound-migration-test'
const FAILURE_DATABASE = 'compound-migration-failure-test'

describe('IndexedDB payment commitment migration', () => {
  beforeAll(async () => {
    await closeDatabaseForTests()
    for (const name of [MIGRATION_DATABASE, FAILURE_DATABASE]) {
      await new Promise<void>(resolve => {
        const request = indexedDB.deleteDatabase(name)
        request.onsuccess = () => resolve()
        request.onerror = () => resolve()
        request.onblocked = () => resolve()
      })
    }
  })

  afterAll(async () => {
    await closeDatabaseForTests()
    for (const name of [MIGRATION_DATABASE, FAILURE_DATABASE]) {
      await new Promise<void>(resolve => {
        const request = indexedDB.deleteDatabase(name)
        request.onsuccess = () => resolve()
        request.onerror = () => resolve()
        request.onblocked = () => resolve()
      })
    }
  })

  it('preserves v9 financial records and creates sync stores', async () => {
    const legacy = await openDB(MIGRATION_DATABASE, 9, {
      upgrade(database) {
        const transactions = database.createObjectStore('transactions', { keyPath: 'id' })
        transactions.createIndex('by-updated-at', 'updated_at')
        const accounts = database.createObjectStore('accounts', { keyPath: 'id' })
        accounts.createIndex('by-updated-at', 'updated_at')
        const budgets = database.createObjectStore('budgets', { keyPath: 'id' })
        budgets.createIndex('by-updated-at', 'updated_at')
        const categories = database.createObjectStore('categories', { keyPath: 'id' })
        categories.createIndex('by-updated-at', 'updated_at')
        const goals = database.createObjectStore('capitalGoals', { keyPath: 'id' })
        goals.createIndex('by-updated-at', 'updated_at')
        const allocations = database.createObjectStore('allocationRules', { keyPath: 'id' })
        allocations.createIndex('by-updated-at', 'updated_at')
        const recurring = database.createObjectStore('recurringTransactions', { keyPath: 'id' })
        recurring.createIndex('by-updated-at', 'updated_at')
        recurring.createIndex('by-next-due-on', 'nextDueOn')
        const obligations = database.createObjectStore('obligations', { keyPath: 'id' })
        obligations.createIndex('by-updated-at', 'updated_at')
        obligations.createIndex('by-due-on', 'dueOn')
        const rates = database.createObjectStore('exchangeRates', { keyPath: 'id' })
        rates.createIndex('by-effective-at', 'effectiveAt')
        rates.createIndex('by-pair', ['baseCurrency', 'quoteCurrency'])
      }
    })
    await legacy.put('categories', { id: 'legacy-pet-category', name: 'Evcil hayvan', kind: 'expense', created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z', deleted_at: null, owner_id: null })
    await legacy.put('transactions', { id: 'legacy-tx', kind: 'expense', categoryId: 'Evcil hayvan', created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z', deleted_at: null, owner_id: null })
    await legacy.put('transactions', { id: 'legacy-unknown-tx', kind: 'expense', categoryId: 'Eski etiket', created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z', deleted_at: null, owner_id: null })
    await legacy.put('budgets', { id: 'legacy-budget', categoryId: 'Evcil hayvan', created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z', deleted_at: null, owner_id: null })
    await legacy.put('recurringTransactions', { id: 'legacy-recurring', kind: 'expense', categoryId: 'Evcil hayvan', created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z', deleted_at: null, owner_id: null })
    await legacy.put('obligations', {
      id: 'legacy-obligation', title: 'Kira', amount: { minorUnits: 125000, currency: 'TRY' },
      dueOn: '2026-12-15', accountId: null, status: 'pending', note: null,
      created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z',
      deleted_at: null, owner_id: null
    })
    await legacy.put('accounts', {
      id: 'preserved-account',
      name: 'Legacy',
      created_at: '2026-12-01T00:00:00.000Z',
      updated_at: '2026-12-01T00:00:00.000Z',
      deleted_at: null,
      owner_id: null
    })
    legacy.close()

    const upgraded = await getDatabase(MIGRATION_DATABASE)
    expect(upgraded.version).toBe(16)
    expect(upgraded.objectStoreNames.contains('syncOutbox')).toBe(true)
    expect(upgraded.objectStoreNames.contains('syncConflicts')).toBe(true)
    expect(upgraded.objectStoreNames.contains('cardStatements')).toBe(true)
    expect(upgraded.transaction('obligations').store.indexNames.contains('by-source-key')).toBe(true)
    expect(await upgraded.get('obligations', 'legacy-obligation')).toMatchObject({ origin: { kind: 'manual' }, sourceKey: 'manual:legacy-obligation' })
    expect(upgraded.objectStoreNames.contains('debts')).toBe(true)
    expect(upgraded.objectStoreNames.contains('assetHoldings')).toBe(true)
    expect(upgraded.objectStoreNames.contains('assetValuations')).toBe(true)
    expect(upgraded.objectStoreNames.contains('categoryRules')).toBe(true)
    expect(await upgraded.get('accounts', 'preserved-account')).toMatchObject({ name: 'Legacy' })
    expect(await upgraded.getAll('syncOutbox')).toEqual([])
    expect(await upgraded.getAll('syncConflicts')).toEqual([])
    const migratedCategory = (await upgraded.getAll('categories')).find(item => item.name === 'Evcil hayvan')!
    expect(migratedCategory).toMatchObject({ parentId: null, color: '#9299A3', icon: 'shapes', isSystem: false, archivedAt: null })
    expect((await upgraded.get('transactions', 'legacy-tx'))?.categoryId).toBe(migratedCategory.id)
    const fallbackCategory = (await upgraded.getAll('categories')).find(item => item.name === 'Eski etiket')!
    expect((await upgraded.get('transactions', 'legacy-unknown-tx'))?.categoryId).toBe(fallbackCategory.id)
    expect((await upgraded.get('budgets', 'legacy-budget'))?.categoryId).toBe(migratedCategory.id)
    expect((await upgraded.get('recurringTransactions', 'legacy-recurring'))?.categoryId).toBe(migratedCategory.id)
    expect((await upgraded.getAll('categories')).some(item => item.name === 'Market' && item.isSystem)).toBe(true)
  })
  it('aborts the entire migration when a legacy category cannot be generated', async () => {
    const legacyCategory = {
      id: 'rollback-category', name: 'Eski kategori', kind: 'expense',
      created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z',
      deleted_at: null, owner_id: null
    }
    const legacy = await openDB(FAILURE_DATABASE, 9, {
      upgrade(database) {
        database.createObjectStore('transactions', { keyPath: 'id' })
        database.createObjectStore('budgets', { keyPath: 'id' })
        database.createObjectStore('categories', { keyPath: 'id' })
        database.createObjectStore('obligations', { keyPath: 'id' })
        database.createObjectStore('recurringTransactions', { keyPath: 'id' })
      }
    })
    await legacy.put('categories', legacyCategory)
    await legacy.put('transactions', {
      id: 'rollback-transaction', kind: 'expense', categoryId: 'Bilinmeyen kategori',
      created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z',
      deleted_at: null, owner_id: null
    })
    legacy.close()

    const randomUUID = vi.spyOn(crypto, 'randomUUID').mockImplementation(() => {
      throw new Error('forced migration failure')
    })
    try {
      await expect(getDatabase(FAILURE_DATABASE)).rejects.toBeDefined()
    } finally {
      randomUUID.mockRestore()
    }

    const unchanged = await openDB(FAILURE_DATABASE)
    expect(unchanged.version).toBe(9)
    expect(await unchanged.getAll('categories')).toEqual([legacyCategory])
    expect((await unchanged.get('transactions', 'rollback-transaction'))?.categoryId).toBe('Bilinmeyen kategori')
    unchanged.close()
  })

})
