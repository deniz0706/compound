import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction, type StoreNames } from 'idb'
import type { FinancialTransaction } from '../../domain/transaction'
import type { FinancialAccount } from '../../domain/account'
import type { CategoryBudget } from '../../domain/budget'
import type { FinancialCategory } from '../../domain/category'
import { SYSTEM_CATEGORIES, createSystemCategories } from '../../domain/category'
import { normalizePaymentCommitment, type FinancialObligation } from '../../domain/obligation'
import type { FinancialDebt } from '../../domain/debt'
import type { AllocationRule } from '../../domain/allocation'
import type { CapitalGoal } from '../../domain/capital-goal'
import type { RecurringTransaction } from '../../domain/recurring-transaction'
import type { ExchangeRate } from '../../domain/exchange-rate'
import type { AssetHolding, AssetValuation } from '../../domain/asset'
import type { SyncOutboxEntry, SyncConflictEntry } from '../sync/sync-storage'
import type { CategoryRule } from '../../domain/categorization'
import type { CardStatementRecord } from '../../domain/card-statement-record'

interface CompoundDB extends DBSchema {
  transactions: { key: string; value: FinancialTransaction; indexes: { 'by-updated-at': string } }
  accounts: { key: string; value: FinancialAccount; indexes: { 'by-updated-at': string } }
  budgets: { key: string; value: CategoryBudget; indexes: { 'by-updated-at': string } }
  categories: { key: string; value: FinancialCategory; indexes: { 'by-updated-at': string } }
  capitalGoals: { key: string; value: CapitalGoal; indexes: { 'by-updated-at': string } }
  allocationRules: { key: string; value: AllocationRule; indexes: { 'by-updated-at': string } }
  recurringTransactions: { key: string; value: RecurringTransaction; indexes: { 'by-updated-at': string; 'by-next-due-on': string } }
  obligations: { key: string; value: FinancialObligation; indexes: { 'by-updated-at': string; 'by-due-on': string; 'by-source-key': string } }
  debts: { key: string; value: FinancialDebt; indexes: { 'by-updated-at': string; 'by-due-on': string } }
  exchangeRates: { key: string; value: ExchangeRate; indexes: { 'by-effective-at': string; 'by-pair': [string, string] } }
  assetHoldings: { key: string; value: AssetHolding; indexes: { 'by-updated-at': string; 'by-instrument': string } }
  assetValuations: { key: string; value: AssetValuation; indexes: { 'by-effective-at': string; 'by-holding': string } }
  syncOutbox: { key: string; value: SyncOutboxEntry; indexes: { 'by-created-at': string; 'by-record-id': string } }
  syncConflicts: { key: string; value: SyncConflictEntry; indexes: { 'by-detected-at': string; 'by-record-id': string } }
  categoryRules: { key: string; value: CategoryRule }
  cardStatements: { key: string; value: CardStatementRecord; indexes: { 'by-account': string; 'by-closing-date': string } }
}

const DATABASE_NAME = 'compound-local'
const DATABASE_VERSION = 16

const databasePromises = new Map<string, Promise<IDBPDatabase<CompoundDB>>>()

type LegacyCategory = Record<string, unknown> & { id: string; name: string; kind: 'income' | 'expense'; created_at: string; updated_at: string; deleted_at: string | null; owner_id: string | null }

async function migrateLegacyCategoryReferences(
  transaction: IDBPTransaction<CompoundDB, Array<StoreNames<CompoundDB>>, 'versionchange'>
): Promise<void> {
  const categoryStore = transaction.objectStore('categories')
  const categories = await categoryStore.getAll() as unknown as LegacyCategory[]
  const now = new Date().toISOString()
  const migrated = categories.map(category => ({
    ...category,
    parentId: typeof category.parentId === 'string' ? category.parentId : null,
    color: typeof category.color === 'string' ? category.color : '#9299A3',
    icon: typeof category.icon === 'string' ? category.icon : 'shapes',
    sortOrder: Number.isSafeInteger(category.sortOrder) ? Number(category.sortOrder) : 100,
    archivedAt: typeof category.archivedAt === 'string' ? category.archivedAt : category.deleted_at,
    deleted_at: null,
    isSystem: category.isSystem === true
  })) as FinancialCategory[]

  const byName = new Map<string, string>()
  for (const system of SYSTEM_CATEGORIES) byName.set(system.kind + ':' + system.name.trim().toLocaleLowerCase('tr-TR'), system.id)
  for (const category of migrated) {
    const key = category.kind + ':' + category.name.trim().toLocaleLowerCase('tr-TR')
    if (!byName.has(key)) byName.set(key, category.id)
  }

  const missingSystems = createSystemCategories(new Date(now)).filter(system => !categories.some(existing => existing.id === system.id))
  for (const category of migrated) await categoryStore.put(category)
  for (const category of missingSystems) await categoryStore.put(category)

  const resolve = async (value: unknown, kind: 'income' | 'expense'): Promise<string | null> => {
    if (typeof value !== 'string' || !value.trim()) return null
    if (SYSTEM_CATEGORIES.some(item => item.id === value)) return value
    const key = kind + ':' + value.trim().toLocaleLowerCase('tr-TR')
    const known = byName.get(key)
    if (known) return known
    const id = crypto.randomUUID()
    const created: FinancialCategory = {
      id, name: value.trim(), kind, parentId: null, color: '#9299A3', icon: 'shapes',
      sortOrder: 1000, archivedAt: null, isSystem: false,
      created_at: now, updated_at: now, deleted_at: null, owner_id: null
    }
    await categoryStore.put(created)
    migrated.push(created)
    byName.set(key, id)
    return id
  }

  for (const storeName of ['transactions', 'budgets', 'recurringTransactions'] as const) {
    const store = transaction.objectStore(storeName)
    const rows = await store.getAll()
    for (const row of rows) {
      const kind = storeName === 'budgets' ? 'expense' : ('kind' in row && row.kind === 'income' ? 'income' : 'expense')
      if (row.categoryId !== null && row.categoryId !== undefined) {
        row.categoryId = await resolve(row.categoryId, kind)
        await store.put(row)
      }
    }
  }

  if (transaction.objectStoreNames.contains('syncOutbox')) {
    const outbox = transaction.objectStore('syncOutbox')
    const entries = await outbox.getAll()
    for (const entry of entries) {
      const record = entry.record as unknown as Record<string, unknown>
      if (entry.recordType === 'categories') {
        entry.record = {
          ...record,
          parentId: typeof record.parentId === 'string' ? record.parentId : null,
          color: typeof record.color === 'string' ? record.color : '#9299A3',
          icon: typeof record.icon === 'string' ? record.icon : 'shapes',
          sortOrder: Number.isSafeInteger(record.sortOrder) ? Number(record.sortOrder) : 100,
          archivedAt: typeof record.archivedAt === 'string' ? record.archivedAt : typeof record.deleted_at === 'string' ? record.deleted_at : null,
          deleted_at: null,
          isSystem: record.isSystem === true
        } as unknown as SyncOutboxEntry['record']
      } else if (entry.recordType === 'transactions' || entry.recordType === 'budgets' || entry.recordType === 'recurringTransactions') {
        const kind = entry.recordType === 'budgets' ? 'expense' : record.kind === 'income' ? 'income' : 'expense'
        if (record.categoryId !== null && record.categoryId !== undefined) record.categoryId = await resolve(record.categoryId, kind)
      }
      await outbox.put(entry)
    }
  }

  if (transaction.objectStoreNames.contains('syncConflicts')) {
    const conflicts = transaction.objectStore('syncConflicts')
    const entries = await conflicts.getAll()
    for (const conflict of entries) {
      for (const side of ['local', 'remote'] as const) {
        const mutableConflict = conflict as unknown as Record<string, unknown>
        const snapshot = mutableConflict[side]
        if (!snapshot || typeof snapshot !== 'object') continue
        const record = snapshot as Record<string, unknown>
        if (conflict.recordType === 'categories') {
          mutableConflict[side] = {
            ...record,
            parentId: typeof record.parentId === 'string' ? record.parentId : null,
            color: typeof record.color === 'string' ? record.color : '#9299A3',
            icon: typeof record.icon === 'string' ? record.icon : 'shapes',
            sortOrder: Number.isSafeInteger(record.sortOrder) ? Number(record.sortOrder) : 100,
            archivedAt: typeof record.archivedAt === 'string' ? record.archivedAt : typeof record.deleted_at === 'string' ? record.deleted_at : null,
            deleted_at: null,
            isSystem: record.isSystem === true
          }
        } else if (conflict.recordType === 'transactions' || conflict.recordType === 'budgets' || conflict.recordType === 'recurringTransactions') {
          const kind = conflict.recordType === 'budgets' ? 'expense' : record.kind === 'income' ? 'income' : 'expense'
          if (record.categoryId !== null && record.categoryId !== undefined) record.categoryId = await resolve(record.categoryId, kind)
          mutableConflict[side] = record
        }
      }
      await conflicts.put(conflict)
    }
  }
}

async function migratePaymentCommitmentOrigins(
  transaction: IDBPTransaction<CompoundDB, Array<StoreNames<CompoundDB>>, 'versionchange'>
): Promise<void> {
  const store = transaction.objectStore('obligations')
  const records = await store.getAll()
  for (const record of records) await store.put(normalizePaymentCommitment(record))
}

export function getDatabase(databaseName = DATABASE_NAME): Promise<IDBPDatabase<CompoundDB>> {
  let databasePromise = databasePromises.get(databaseName)
  if (!databasePromise) {
    databasePromise = openDB<CompoundDB>(databaseName, DATABASE_VERSION, {
      upgrade(database, oldVersion, _newVersion, transaction) {
        if (oldVersion < 1) {
          const transactions = database.createObjectStore('transactions', { keyPath: 'id' })
          transactions.createIndex('by-updated-at', 'updated_at')
        }
        if (oldVersion < 2) {
          const accounts = database.createObjectStore('accounts', { keyPath: 'id' })
          accounts.createIndex('by-updated-at', 'updated_at')
        }
        if (oldVersion < 3) {
          const budgets = database.createObjectStore('budgets', { keyPath: 'id' })
          budgets.createIndex('by-updated-at', 'updated_at')
        }
        if (oldVersion < 4) {
          const categories = database.createObjectStore('categories', { keyPath: 'id' })
          categories.createIndex('by-updated-at', 'updated_at')
        }
        if (oldVersion < 8) {
          const recurring = database.createObjectStore('recurringTransactions', { keyPath: 'id' })
          recurring.createIndex('by-updated-at', 'updated_at')
          recurring.createIndex('by-next-due-on', 'nextDueOn')
        }
        if (oldVersion < 7) {
          const capitalGoals = database.createObjectStore('capitalGoals', { keyPath: 'id' })
          capitalGoals.createIndex('by-updated-at', 'updated_at')
        }
        if (oldVersion < 6) {
          const allocationRules = database.createObjectStore('allocationRules', { keyPath: 'id' })
          allocationRules.createIndex('by-updated-at', 'updated_at')
        }
        if (oldVersion < 9) {
          const exchangeRates = database.createObjectStore('exchangeRates', { keyPath: 'id' })
          exchangeRates.createIndex('by-effective-at', 'effectiveAt')
          exchangeRates.createIndex('by-pair', ['baseCurrency', 'quoteCurrency'])
        }
        if (oldVersion < 10) {
          const outbox = database.createObjectStore('syncOutbox', { keyPath: 'operationId' })
          outbox.createIndex('by-created-at', 'createdAt')
          outbox.createIndex('by-record-id', 'recordId')
          const conflicts = database.createObjectStore('syncConflicts', { keyPath: 'conflictId' })
          conflicts.createIndex('by-detected-at', 'detectedAt')
          conflicts.createIndex('by-record-id', 'recordId')
        }
        if (oldVersion < 5) {
          const obligations = database.createObjectStore('obligations', { keyPath: 'id' })
          obligations.createIndex('by-updated-at', 'updated_at')
          obligations.createIndex('by-due-on', 'dueOn')
        }
        if (oldVersion < 12) database.createObjectStore('categoryRules', { keyPath: 'id' })
        if (oldVersion < 14) {
          const debts = database.createObjectStore('debts', { keyPath: 'id' })
          debts.createIndex('by-updated-at', 'updated_at')
          debts.createIndex('by-due-on', 'dueOn')
        }
        if (oldVersion < 15) {
          const holdings = database.createObjectStore('assetHoldings', { keyPath: 'id' })
          holdings.createIndex('by-updated-at', 'updated_at')
          holdings.createIndex('by-instrument', 'instrumentCode')
          const valuations = database.createObjectStore('assetValuations', { keyPath: 'id' })
          valuations.createIndex('by-effective-at', 'effectiveAt')
          valuations.createIndex('by-holding', 'holdingId')
        }
        if (oldVersion < 13) {
          const statements = database.createObjectStore('cardStatements', { keyPath: 'id' })
          statements.createIndex('by-account', 'accountId')
          statements.createIndex('by-closing-date', 'closingDate')
        }
        if (oldVersion < 16) {
          const obligations = transaction.objectStore('obligations')
          obligations.createIndex('by-source-key', 'sourceKey', { unique: true })
          void transaction.done.catch(() => undefined)
          void migratePaymentCommitmentOrigins(transaction).catch(() => transaction.abort())
        }
        if (oldVersion < 11) {
          void transaction.done.catch(() => undefined)
          void migrateLegacyCategoryReferences(transaction).catch(() => transaction.abort())
        }
      }
    })
    databasePromises.set(databaseName, databasePromise)
  }
  return databasePromise
}

export async function closeDatabaseForTests(): Promise<void> {
  for (const databasePromise of databasePromises.values()) {
    try {
      const database = await databasePromise
      database.close()
    } catch {
      // Failed version-change opens have no live connection to close.
    }
  }
  databasePromises.clear()
}
