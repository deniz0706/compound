import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { FinancialTransaction } from '../../domain/transaction'
import type { FinancialAccount } from '../../domain/account'

interface CompoundDB extends DBSchema {
  transactions: {
    key: string
    value: FinancialTransaction
    indexes: { 'by-updated-at': string }
  }
  accounts: {
    key: string
    value: FinancialAccount
    indexes: { 'by-updated-at': string }
  }
}

const DATABASE_NAME = 'compound-local'
const DATABASE_VERSION = 2

let databasePromise: Promise<IDBPDatabase<CompoundDB>> | undefined

export function getDatabase(): Promise<IDBPDatabase<CompoundDB>> {
  if (!databasePromise) {
    databasePromise = openDB<CompoundDB>(DATABASE_NAME, DATABASE_VERSION, {
      upgrade(database, oldVersion) {
        if (oldVersion < 1) {
          const transactions = database.createObjectStore('transactions', { keyPath: 'id' })
          transactions.createIndex('by-updated-at', 'updated_at')
        }
        if (oldVersion < 2) {
          const accounts = database.createObjectStore('accounts', { keyPath: 'id' })
          accounts.createIndex('by-updated-at', 'updated_at')
        }
      }
    })
  }
  return databasePromise
}

export async function closeDatabaseForTests(): Promise<void> {
  if (!databasePromise) return
  const database = await databasePromise
  database.close()
  databasePromise = undefined
}