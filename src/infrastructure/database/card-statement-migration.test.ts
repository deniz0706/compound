import 'fake-indexeddb/auto'
import { afterAll, describe, expect, it } from 'vitest'
import { closeDatabaseForTests, getDatabase } from './db'

describe('IndexedDB v15 asset and card statement migration', () => {
  afterAll(async () => closeDatabaseForTests())

  it('adds the cardStatements store and indexes without clearing existing account data', async () => {
    await closeDatabaseForTests()
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('compound-local', 12)
      request.onupgradeneeded = () => {
        const db = request.result
        for (const name of ['transactions', 'accounts', 'budgets', 'categories', 'recurringTransactions', 'capitalGoals', 'allocationRules', 'exchangeRates', 'syncOutbox', 'syncConflicts', 'obligations', 'categoryRules']) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: name === 'syncOutbox' ? 'operationId' : name === 'syncConflicts' ? 'conflictId' : 'id' })
        }
        request.transaction!.objectStore('accounts').put({
          id: 'legacy-account', created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z',
          deleted_at: null, owner_id: null, name: 'Eski hesap', type: 'bank',
          openingBalance: { minorUnits: 12345, currency: 'TRY' }, institution: null
        })
      }
      request.onsuccess = () => { request.result.close(); resolve() }
      request.onerror = () => reject(request.error)
    })

    const database = await getDatabase()
    expect(database.version).toBe(15)
    expect(database.objectStoreNames.contains('cardStatements')).toBe(true)
    expect(database.objectStoreNames.contains('assetHoldings')).toBe(true)
    expect(database.objectStoreNames.contains('assetValuations')).toBe(true)
    expect(database.transaction('cardStatements').objectStore('cardStatements').indexNames.contains('by-account')).toBe(true)
    expect(database.transaction('cardStatements').objectStore('cardStatements').indexNames.contains('by-closing-date')).toBe(true)
    expect(await database.get('accounts', 'legacy-account')).toMatchObject({ name: 'Eski hesap', openingBalance: { minorUnits: 12345, currency: 'TRY' } })
  })
})
