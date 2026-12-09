import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { FinancialTransaction } from '../../domain/transaction'

interface CompoundDB extends DBSchema {
  transactions: {
    key: string
    value: FinancialTransaction
    indexes: { 'by-updated-at': string; 'by-deleted-at': string | null }
  }
}

const DATABASE_NAME = 'compound-local'
const DATABASE_VERSION = 1

let databasePromise: Promise<IDBPDatabase<CompoundDB>> | undefined

export function getDatabase(): Promise<IDBPDatabase<CompoundDB>> {
  if (!databasePromise) {
    databasePromise = openDB<CompoundDB>(DATABASE_NAME, DATABASE_VERSION, {
      upgrade(database) {
        const transactions = database.createObjectStore('transactions', { keyPath: 'id' })
        transactions.createIndex('by-updated-at', 'updated_at')
        transactions.createIndex('by-deleted-at', 'deleted_at')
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