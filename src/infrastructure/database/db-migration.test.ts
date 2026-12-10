import 'fake-indexeddb/auto'
import { afterAll, describe, expect, it } from 'vitest'
import { openDB } from 'idb'
import { closeDatabaseForTests, getDatabase } from './db'

describe('IndexedDB v10 migration', () => {
  afterAll(async () => {
    await closeDatabaseForTests()
    await new Promise<void>(resolve => {
      const request = indexedDB.deleteDatabase('compound-local')
      request.onsuccess = () => resolve()
      request.onerror = () => resolve()
      request.onblocked = () => resolve()
    })
  })

  it('preserves v9 financial records and creates sync stores', async () => {
    const legacy = await openDB('compound-local', 9, {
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
    await legacy.put('accounts', {
      id: 'preserved-account',
      name: 'Legacy',
      created_at: '2026-12-01T00:00:00.000Z',
      updated_at: '2026-12-01T00:00:00.000Z',
      deleted_at: null,
      owner_id: null
    })
    legacy.close()

    const upgraded = await getDatabase()
    expect(upgraded.version).toBe(10)
    expect(upgraded.objectStoreNames.contains('syncOutbox')).toBe(true)
    expect(upgraded.objectStoreNames.contains('syncConflicts')).toBe(true)
    expect(await upgraded.get('accounts', 'preserved-account')).toMatchObject({ name: 'Legacy' })
    expect(await upgraded.getAll('syncOutbox')).toEqual([])
    expect(await upgraded.getAll('syncConflicts')).toEqual([])
  })
})
