import type { SyncOutboxEntry, SyncConflictEntry } from './sync/sync-storage'
import { getDatabase } from './database/db'
import { validateAccount, type FinancialAccount } from '../domain/account'
import { validateTransaction, type FinancialTransaction } from '../domain/transaction'
import { validateBudget, type CategoryBudget } from '../domain/budget'
import { validateCategory, type FinancialCategory } from '../domain/category'
import { validateObligation, type FinancialObligation } from '../domain/obligation'
import { validateAllocationRule, type AllocationRule } from '../domain/allocation'
import { validateCapitalGoal, type CapitalGoal } from '../domain/capital-goal'
import { validateRecurringTransaction, type RecurringTransaction } from '../domain/recurring-transaction'
import { validateExchangeRate, type ExchangeRate } from '../domain/exchange-rate'

export const BACKUP_FORMAT_VERSION = 2
export const BACKUP_DATABASE_VERSION = 10
export const BACKUP_STORES = [
  'accounts', 'transactions', 'budgets', 'categories', 'obligations',
  'allocationRules', 'capitalGoals', 'recurringTransactions', 'exchangeRates', 'syncOutbox', 'syncConflicts'
] as const

export type BackupStoreName = typeof BACKUP_STORES[number]
export type RestoreMode = 'merge' | 'replace'

export interface CompoundBackup {
  app: 'COMPOUND'
  formatVersion: number
  databaseVersion: number
  exportedAt: string
  data: Record<BackupStoreName, unknown[]>
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function backupRecordKey(store: BackupStoreName, row: unknown): string {
  if (!isObject(row)) throw new TypeError('Yedekte geçersiz kayıt bulundu.')
  const key = store === 'syncOutbox' ? row.operationId : store === 'syncConflicts' ? row.conflictId : row.id
  if (typeof key !== 'string' || !key.trim()) throw new TypeError(store + ' içinde geçersiz kayıt anahtarı bulundu.')
  return key
}

function validateRecordMetadata(value: unknown, label: string): asserts value is Record<string, unknown> {
  if (!isObject(value)) throw new TypeError(label + ' kaydı nesne olmalı.')
  if (typeof value.id !== 'string' || !value.id.trim()) throw new TypeError(label + ' kaydında geçerli bir ID yok.')
  if (typeof value.created_at !== 'string' || !Number.isFinite(Date.parse(value.created_at))) throw new TypeError(label + ' created_at alanı geçersiz.')
  if (typeof value.updated_at !== 'string' || !Number.isFinite(Date.parse(value.updated_at))) throw new TypeError(label + ' updated_at alanı geçersiz.')
  if (value.deleted_at !== null && (typeof value.deleted_at !== 'string' || !Number.isFinite(Date.parse(value.deleted_at)))) throw new TypeError(label + ' deleted_at alanı geçersiz.')
  if (value.owner_id !== null && value.owner_id !== undefined && typeof value.owner_id !== 'string') throw new TypeError(label + ' owner_id alanı geçersiz.')
}

function validateMoney(value: unknown, label: string): void {
  if (!isObject(value) || !Number.isSafeInteger(value.minorUnits) || typeof value.currency !== 'string' || !/^[A-Z]{3}$/.test(value.currency)) {
    throw new TypeError(label + ' tutarı geçersiz.')
  }
}

function validateRows<T>(rows: unknown[], label: string, validator: (row: T) => void): T[] {
  const ids = new Set<string>()
  for (const row of rows) {
    validateRecordMetadata(row, label)
    const id = (row as Record<string, unknown>).id as string
    if (ids.has(id)) throw new TypeError(label + ' içinde yinelenen kayıt ID bulundu: ' + id)
    ids.add(id)
    validator(row as T)
  }
  return rows as T[]
}

export function validateCompoundBackup(value: unknown): CompoundBackup {
  if (!isObject(value) || value.app !== 'COMPOUND') throw new TypeError('Bu dosya geçerli bir COMPOUND yedeği değil.')
  if (value.formatVersion !== 1 && value.formatVersion !== BACKUP_FORMAT_VERSION) throw new TypeError('Desteklenmeyen yedek dosyası sürümü.')
  if (typeof value.databaseVersion !== 'number' || value.databaseVersion > BACKUP_DATABASE_VERSION || value.databaseVersion < 1) {
    throw new TypeError('Bu yedek dosyası uygulamanın bu sürümüyle uyumlu değil.')
  }
  if (typeof value.exportedAt !== 'string' || !Number.isFinite(Date.parse(value.exportedAt))) throw new TypeError('Yedek tarihi geçersiz.')
  if (!isObject(value.data)) throw new TypeError('Yedek verileri bulunamadı.')
  for (const store of BACKUP_STORES) {
    const legacySyncStore = value.formatVersion === 1 && (store === 'syncOutbox' || store === 'syncConflicts')
    if (legacySyncStore && value.data[store] === undefined) value.data[store] = []
    if (!Array.isArray(value.data[store])) throw new TypeError('Yedekte ' + store + ' verileri eksik veya bozuk.')
  }

  const data = value.data as Record<BackupStoreName, unknown[]>
  const accounts = validateRows<FinancialAccount>(data.accounts, 'Hesap', row => {
    validateMoney(row.openingBalance, 'Hesap açılış')
    validateAccount(row)
  })
  const accountMap = new Map(accounts.map(account => [account.id, account]))

  validateRows<FinancialTransaction>(data.transactions, 'İşlem', row => {
    validateMoney(row.amount, 'İşlem')
    validateTransaction(row)
    const source = accountMap.get(row.accountId)
    if (!source || source.openingBalance.currency !== row.amount.currency) throw new TypeError('İşlem hesabı bulunamadı veya para birimi uyuşmuyor.')
    if (row.kind === 'transfer') {
      const destination = accountMap.get(row.destinationAccountId!)
      if (!destination || destination.openingBalance.currency !== row.amount.currency) throw new TypeError('Transfer hedef hesabı bulunamadı veya para birimi uyuşmuyor.')
    }
  })
  validateRows<CategoryBudget>(data.budgets, 'Bütçe', row => { validateMoney(row.amount, 'Bütçe'); validateBudget(row) })
  validateRows<FinancialCategory>(data.categories, 'Kategori', validateCategory)
  validateRows<FinancialObligation>(data.obligations, 'Ödeme', row => {
    validateMoney(row.amount, 'Ödeme')
    validateObligation(row)
    if (row.accountId) {
      const account = accountMap.get(row.accountId)
      if (!account || account.openingBalance.currency !== row.amount.currency) throw new TypeError('Ödeme hesabı bulunamadı veya para birimi uyuşmuyor.')
    }
  })
  validateRows<AllocationRule>(data.allocationRules, 'Dağılım kuralı', validateAllocationRule)
  validateRows<CapitalGoal>(data.capitalGoals, 'Sermaye hedefi', row => {
    validateMoney(row.target, 'Sermaye hedefi')
    validateCapitalGoal(row, accounts)
  })
  validateRows<RecurringTransaction>(data.recurringTransactions, 'Tekrarlayan işlem', row => {
    validateMoney(row.amount, 'Tekrarlayan işlem')
    validateRecurringTransaction(row)
    const account = accountMap.get(row.accountId)
    if (!account || account.deleted_at !== null || account.type === 'credit' || account.openingBalance.currency !== row.amount.currency) {
      throw new TypeError('Tekrarlayan işlem hesabı geçersiz.')
    }
  })
  validateRows<ExchangeRate>(data.exchangeRates, 'Döviz kuru', validateExchangeRate)
  const outboxIds = new Set<string>()
  for (const row of data.syncOutbox as SyncOutboxEntry[]) {
    if (!isObject(row) || typeof row.operationId !== 'string' || !row.operationId.trim() ||
      typeof row.recordType !== 'string' || !BACKUP_STORES.slice(0, 9).includes(row.recordType as never) ||
      typeof row.recordId !== 'string' || !row.recordId.trim() ||
      !Number.isSafeInteger(row.attempts) || row.attempts < 0 ||
      typeof row.createdAt !== 'string' || !Number.isFinite(Date.parse(row.createdAt)) ||
      (row.baseUpdatedAt !== null && !Number.isFinite(Date.parse(row.baseUpdatedAt))) ||
      !isObject(row.record) || row.record.id !== row.recordId) {
      throw new TypeError('Senkronizasyon kuyruğunda geçersiz kayıt bulundu.')
    }
    validateRecordMetadata(row.record, 'Senkronizasyon kuyruğu')
    if (outboxIds.has(row.operationId)) throw new TypeError('Senkronizasyon kuyruğunda yinelenen işlem kimliği var.')
    outboxIds.add(row.operationId)
  }
  const conflictIds = new Set<string>()
  for (const row of data.syncConflicts as SyncConflictEntry[]) {
    if (!isObject(row) || typeof row.conflictId !== 'string' || !row.conflictId.trim() ||
      typeof row.recordType !== 'string' || typeof row.recordId !== 'string' ||
      typeof row.detectedAt !== 'string' || !Number.isFinite(Date.parse(row.detectedAt)) ||
      (row.baseUpdatedAt !== null && !Number.isFinite(Date.parse(row.baseUpdatedAt))) ||
      !isObject(row.local) || row.local.id !== row.recordId ||
      (row.remote !== null && (!isObject(row.remote) || row.remote.id !== row.recordId))) {
      throw new TypeError('Senkronizasyon çakışma kaydında geçersiz veri bulundu.')
    }
    validateRecordMetadata(row.local, 'Yerel çakışma')
    if (row.remote) validateRecordMetadata(row.remote, 'Uzak çakışma')
    if (conflictIds.has(row.conflictId)) throw new TypeError('Senkronizasyon çakışmalarında yinelenen kimlik var.')
    conflictIds.add(row.conflictId)
  }

  const goalAccounts = new Set<string>()
  for (const goal of data.capitalGoals as CapitalGoal[]) {
    if (goal.deleted_at === null) {
      if (goalAccounts.has(goal.accountId)) throw new TypeError('Bir hesap birden fazla aktif sermaye hedefine bağlanamaz.')
      goalAccounts.add(goal.accountId)
    }
  }
  const categoryNames = new Set<string>()
  for (const category of data.categories as FinancialCategory[]) {
    if (category.deleted_at !== null) continue
    const key = category.kind + ':' + category.name.trim().toLocaleLowerCase('tr-TR')
    if (categoryNames.has(key)) throw new TypeError('Aynı türde yinelenen kategori adı bulundu.')
    categoryNames.add(key)
  }
  return value as unknown as CompoundBackup
}

export async function createCompoundBackup(now = new Date()): Promise<CompoundBackup> {
  const database = await getDatabase()
  const transaction = database.transaction(BACKUP_STORES as never, 'readonly')
  const entries = await Promise.all(BACKUP_STORES.map(async store => [
    store,
    await transaction.objectStore(store as never).getAll() as unknown[]
  ] as const))
  await transaction.done
  const data = Object.fromEntries(entries) as Record<BackupStoreName, unknown[]>
  return {
    app: 'COMPOUND',
    formatVersion: BACKUP_FORMAT_VERSION,
    databaseVersion: BACKUP_DATABASE_VERSION,
    exportedAt: now.toISOString(),
    data
  }
}

export async function restoreCompoundBackup(input: unknown, mode: RestoreMode): Promise<{ imported: number; total: number }> {
  const backup = validateCompoundBackup(input)
  if (mode !== 'merge' && mode !== 'replace') throw new TypeError('Geçersiz geri yükleme yöntemi.')
  const database = await getDatabase()
  const transaction = database.transaction(BACKUP_STORES as never, 'readwrite')
  const stores = new Map<BackupStoreName, unknown[]>()

  for (const name of BACKUP_STORES) {
    const objectStore = transaction.objectStore(name as never)
    const current = await objectStore.getAll() as unknown[]
    const incoming = backup.data[name]
    if (mode === 'merge') {
      const existingIds = new Set(current.map(row => backupRecordKey(name, row)))
      const collision = incoming.find(row => existingIds.has(backupRecordKey(name, row)))
      if (collision) {
        throw new TypeError('Birleştirme durduruldu: ' + name + ' içinde aynı kayıt anahtarı zaten mevcut. Mevcut veriler değiştirilmedi.')
      }
      stores.set(name, [...current, ...incoming])
    } else {
      stores.set(name, incoming)
    }
  }

  const combined = { ...backup, data: Object.fromEntries(stores) } as CompoundBackup
  validateCompoundBackup(combined)
  let imported = 0
  for (const name of BACKUP_STORES) {
    const objectStore = transaction.objectStore(name as never)
    if (mode === 'replace') await objectStore.clear()
    for (const row of backup.data[name]) {
      await objectStore.put(row as never)
      imported += 1
    }
  }
  await transaction.done
  return { imported, total: BACKUP_STORES.reduce((sum, name) => sum + backup.data[name].length, 0) }
}
