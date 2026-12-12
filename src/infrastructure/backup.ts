import { SYNCABLE_STORES, type SyncOutboxEntry, type SyncConflictEntry, type SyncableStore } from './sync/sync-storage'
import { validateCardStatementRecord, type CardStatementRecord } from '../domain/card-statement-record'
import { getDatabase } from './database/db'
import { validateAccount, type FinancialAccount } from '../domain/account'
import { validateTransaction, type FinancialTransaction } from '../domain/transaction'
import { validateBudget, type CategoryBudget } from '../domain/budget'
import { validateCategory, createSystemCategories, SYSTEM_CATEGORIES, type FinancialCategory, type CategoryKind } from '../domain/category'
import { getPaymentCommitmentSourceKey, normalizePaymentCommitment, validateObligation, type FinancialObligation, type PaymentCommitment } from '../domain/obligation'
import { validateDebt, validateDebtOriginationTransaction, validateDebtRepaymentTransaction, type FinancialDebt } from '../domain/debt'
import { validateAllocationRule, type AllocationRule } from '../domain/allocation'
import { validateCapitalGoal, type CapitalGoal } from '../domain/capital-goal'
import { validateRecurringTransaction, type RecurringTransaction } from '../domain/recurring-transaction'
import { validateExchangeRate, type ExchangeRate } from '../domain/exchange-rate'
import { validateAssetHolding, validateAssetValuation, type AssetHolding, type AssetValuation } from '../domain/asset'
import { validateCategoryRule, type CategoryRule } from '../domain/categorization'
import { localDateString } from '../domain/date'
import { validateAssetTradeLedger } from '../domain/asset-trade'
import { buildPaymentCommitmentMigrationReport, type PaymentCommitmentMigrationReport } from '../domain/payment-commitment-migration'

export const BACKUP_FORMAT_VERSION = 8
export const BACKUP_DATABASE_VERSION = 16
export const BACKUP_STORES = [
  'accounts', 'transactions', 'budgets', 'categories', 'obligations', 'debts',
  'allocationRules', 'capitalGoals', 'recurringTransactions', 'exchangeRates', 'assetHoldings', 'assetValuations', 'syncOutbox', 'syncConflicts', 'categoryRules', 'cardStatements'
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

function normalizeLegacyCategoryBackup(input: Record<string, unknown>): Record<string, unknown> {
  const cloned = JSON.parse(JSON.stringify(input)) as Record<string, unknown>
  const data = cloned.data as Record<string, unknown[]>
  data.obligations = data.obligations ?? []
  data.debts = data.debts ?? []
  data.assetHoldings = data.assetHoldings ?? []
  data.assetValuations = data.assetValuations ?? []
  data.cardStatements = data.cardStatements ?? []
  data.syncOutbox = data.syncOutbox ?? []
  data.syncConflicts = data.syncConflicts ?? []
  data.categoryRules = data.categoryRules ?? []
  data.obligations = data.obligations.map(row => normalizePaymentCommitment(row as FinancialObligation))
  const exportedAt = typeof cloned.exportedAt === 'string' ? cloned.exportedAt : new Date().toISOString()
  const legacyCategories = (data.categories ?? []) as Array<Record<string, unknown>>
  const categories: Array<Record<string, unknown>> = legacyCategories.map(category => ({
    ...category,
    parentId: typeof category.parentId === 'string' ? category.parentId : null,
    color: typeof category.color === 'string' ? category.color : '#9299A3',
    icon: typeof category.icon === 'string' ? category.icon : 'shapes',
    sortOrder: Number.isSafeInteger(category.sortOrder) ? category.sortOrder : 100,
    archivedAt: typeof category.archivedAt === 'string' ? category.archivedAt : category.deleted_at ?? null,
    deleted_at: null,
    isSystem: category.isSystem === true
  }))
  const knownIds = new Set(categories.map(category => category.id))
  for (const system of createSystemCategories(new Date(exportedAt))) {
    if (!knownIds.has(system.id)) categories.push({ ...system } as unknown as Record<string, unknown>)
  }
  const byName = new Map<string, string>()
  for (const system of SYSTEM_CATEGORIES) byName.set(system.kind + ':' + system.name.toLocaleLowerCase('tr-TR'), system.id)
  for (const category of categories) {
    if (typeof category.id === 'string' && typeof category.name === 'string' && (category.kind === 'income' || category.kind === 'expense')) {
      const key = category.kind + ':' + category.name.trim().toLocaleLowerCase('tr-TR')
      if (!byName.has(key)) byName.set(key, category.id)
    }
  }
  const resolve = (value: unknown, kind: CategoryKind): string | null => {
    if (typeof value !== 'string' || !value.trim()) return null
    if (knownIds.has(value) || SYSTEM_CATEGORIES.some(category => category.id === value)) return value
    const key = kind + ':' + value.trim().toLocaleLowerCase('tr-TR')
    const existing = byName.get(key)
    if (existing) return existing
    const timestamp = exportedAt
    const id = crypto.randomUUID()
    categories.push({
      id, name: value.trim(), kind, parentId: null, color: '#9299A3', icon: 'shapes',
      sortOrder: 1000, archivedAt: null, isSystem: false,
      created_at: timestamp, updated_at: timestamp, deleted_at: null, owner_id: null
    })
    byName.set(key, id)
    return id
  }
  const convertRecord = (record: Record<string, unknown>, recordType: string) => {
    if (record.categoryId === null || record.categoryId === undefined) return
    const kind: CategoryKind = recordType === 'budgets' ? 'expense' : record.kind === 'income' ? 'income' : 'expense'
    record.categoryId = resolve(record.categoryId, kind)
  }
  for (const record of (data.transactions ?? []) as Array<Record<string, unknown>>) convertRecord(record, 'transactions')
  for (const record of (data.budgets ?? []) as Array<Record<string, unknown>>) convertRecord(record, 'budgets')
  for (const record of (data.recurringTransactions ?? []) as Array<Record<string, unknown>>) convertRecord(record, 'recurringTransactions')
  for (const entry of (data.syncOutbox ?? []) as Array<Record<string, unknown>>) {
    if (entry.record && typeof entry.record === 'object') {
      if (entry.recordType === 'categories') {
        const record = entry.record as Record<string, unknown>
        entry.record = {
          ...record,
          parentId: typeof record.parentId === 'string' ? record.parentId : null,
          color: typeof record.color === 'string' ? record.color : '#9299A3',
          icon: typeof record.icon === 'string' ? record.icon : 'shapes',
          sortOrder: Number.isSafeInteger(record.sortOrder) ? record.sortOrder : 100,
          archivedAt: typeof record.archivedAt === 'string' ? record.archivedAt : record.deleted_at ?? null,
          deleted_at: null,
          isSystem: record.isSystem === true
        }
      } else convertRecord(entry.record as Record<string, unknown>, String(entry.recordType))
    }
  }
  for (const conflict of (data.syncConflicts ?? []) as Array<Record<string, unknown>>) {
    for (const side of ['local', 'remote']) {
      const snapshot = conflict[side]
      if (snapshot && typeof snapshot === 'object') {
        if (conflict.recordType === 'categories') {
          const record = snapshot as Record<string, unknown>
          conflict[side] = {
            ...record,
            parentId: typeof record.parentId === 'string' ? record.parentId : null,
            color: typeof record.color === 'string' ? record.color : '#9299A3',
            icon: typeof record.icon === 'string' ? record.icon : 'shapes',
            sortOrder: Number.isSafeInteger(record.sortOrder) ? record.sortOrder : 100,
            archivedAt: typeof record.archivedAt === 'string' ? record.archivedAt : record.deleted_at ?? null,
            deleted_at: null,
            isSystem: record.isSystem === true
          }
        } else convertRecord(snapshot as Record<string, unknown>, String(conflict.recordType))
      }
    }
  }
  data.categories = categories
  cloned.formatVersion = BACKUP_FORMAT_VERSION
  cloned.databaseVersion = BACKUP_DATABASE_VERSION
  return cloned
}

export function validateCompoundBackup(value: unknown): CompoundBackup {
  if (!isObject(value) || value.app !== 'COMPOUND') throw new TypeError('Bu dosya geçerli bir COMPOUND yedeği değil.')
  let backupValue: Record<string, unknown> = value
  if (typeof backupValue.formatVersion !== 'number' || (backupValue.formatVersion !== 1 && backupValue.formatVersion !== 2 && backupValue.formatVersion !== 3 && backupValue.formatVersion !== 4 && backupValue.formatVersion !== 5 && backupValue.formatVersion !== 6 && backupValue.formatVersion !== 7 && backupValue.formatVersion !== BACKUP_FORMAT_VERSION)) throw new TypeError('Desteklenmeyen yedek dosyası sürümü.')
  if (backupValue.formatVersion < BACKUP_FORMAT_VERSION) backupValue = normalizeLegacyCategoryBackup(backupValue)
  if (typeof backupValue.databaseVersion !== 'number' || backupValue.databaseVersion > BACKUP_DATABASE_VERSION || backupValue.databaseVersion < 1) {
    throw new TypeError('Bu yedek dosyası uygulamanın bu sürümüyle uyumlu değil.')
  }
  if (typeof backupValue.exportedAt !== 'string' || !Number.isFinite(Date.parse(backupValue.exportedAt))) throw new TypeError('Yedek tarihi geçersiz.')
  if (!isObject(backupValue.data)) throw new TypeError('Yedek verileri bulunamadı.')
  for (const store of BACKUP_STORES) {
    const legacySyncStore = backupValue.formatVersion === 1 && (store === 'syncOutbox' || store === 'syncConflicts')
    if (legacySyncStore && backupValue.data[store] === undefined) backupValue.data[store] = []
    if (!Array.isArray(backupValue.data[store])) throw new TypeError('Yedekte ' + store + ' verileri eksik veya bozuk.')
  }

  const data = backupValue.data as Record<BackupStoreName, unknown[]>
  const accounts = validateRows<FinancialAccount>(data.accounts, 'Hesap', row => {
    validateMoney(row.openingBalance, 'Hesap açılış')
    validateAccount(row)
  })
  const accountMap = new Map(accounts.map(account => [account.id, account]))

  const categoryRows = validateRows<FinancialCategory>(data.categories, 'Kategori', row => validateCategory(row, data.categories as FinancialCategory[]))
  const categoryIds = new Set(categoryRows.map(category => category.id))
  for (const category of categoryRows) if (category.parentId && !categoryIds.has(category.parentId)) throw new TypeError('Kategori üst kaydı yedekte bulunamadı.')
  const categoryNames = new Set<string>()
  for (const category of categoryRows) {
    if (category.deleted_at !== null || category.archivedAt !== null) continue
    const key = category.kind + ':' + category.name.trim().toLocaleLowerCase('tr-TR')
    if (categoryNames.has(key)) throw new TypeError('Aynı türde yinelenen kategori adı bulundu.')
    categoryNames.add(key)
  }
  const categoryMap = new Map(categoryRows.map(category => [category.id, category]))

  validateRows<FinancialTransaction>(data.transactions, 'İşlem', row => {
    validateMoney(row.amount, 'İşlem')
    validateTransaction(row)
    if (row.categoryId) { const category = categoryMap.get(row.categoryId); if (!category || category.kind !== (row.kind === 'income' ? 'income' : 'expense')) throw new TypeError('İşlem kategorisi yedekte bulunamadı veya türü uyuşmuyor.') }
    for (const split of row.splits ?? []) { if (split.categoryId) { const category = categoryMap.get(split.categoryId); if (!category || category.kind !== row.kind) throw new TypeError('Bölünmüş işlem kategorisi yedekte bulunamadı veya türü uyuşmuyor.') } }
    const source = accountMap.get(row.accountId)
    if (!source || source.openingBalance.currency !== row.amount.currency) throw new TypeError('İşlem hesabı bulunamadı veya para birimi uyuşmuyor.')
    if (row.kind === 'transfer') {
      const destination = accountMap.get(row.destinationAccountId!)
      if (!destination || destination.openingBalance.currency !== row.amount.currency) throw new TypeError('Transfer hedef hesabı bulunamadı veya para birimi uyuşmuyor.')
    }
  })
  const transactionMap = new Map((data.transactions as FinancialTransaction[]).map(item => [item.id, item]))
  try {
    validateAssetTradeLedger(data.transactions as FinancialTransaction[])
  } catch (cause) {
    throw new TypeError('Yedekte varlık alım/satım hareketlerinin anapara-masraf eşleşmesi bozuk: ' + (cause instanceof Error ? cause.message : 'Bilinmeyen hata.'))
  }

  validateRows<CategoryBudget>(data.budgets, 'Bütçe', row => { validateMoney(row.amount, 'Bütçe'); validateBudget(row); const category = categoryMap.get(row.categoryId); if (!category || category.kind !== 'expense') throw new TypeError('Bütçe kategorisi yedekte bulunamadı.') })
  const debtRepaymentAllocations = new Map<string, number>()
  const debtOriginIds = new Set<string>()
  validateRows<FinancialDebt>(data.debts, 'Borç/alacak', row => {
    validateDebt(row)
    if (debtOriginIds.has(row.originTransactionId)) throw new TypeError('Bir başlangıç hareketi birden fazla borç kaydına bağlanamaz.')
    debtOriginIds.add(row.originTransactionId)
    const origin = transactionMap.get(row.originTransactionId)
    if (!origin) throw new TypeError('Borç başlangıç hareketi yedekte bulunamadı.')
    validateDebtOriginationTransaction(row, origin)
    for (const repayment of row.repayments) {
      const transaction = transactionMap.get(repayment.transactionId)
      if (!transaction) throw new TypeError('Borç geri ödemesi yedekte geçerli bir defter işlemine bağlı olmalı.')
      validateDebtRepaymentTransaction(row, repayment, transaction)
      const allocated = (debtRepaymentAllocations.get(repayment.transactionId) ?? 0) + repayment.amount.minorUnits
      if (!Number.isSafeInteger(allocated) || allocated > transaction.amount.minorUnits) throw new TypeError('Borç geri ödeme eşleştirmeleri defter işlem tutarını aşıyor.')
      debtRepaymentAllocations.set(repayment.transactionId, allocated)
    }
  })
  const assetHoldingRows = validateRows<AssetHolding>(data.assetHoldings, 'Varlık', validateAssetHolding)
  const assetHoldingIds = new Set(assetHoldingRows.map(item => item.id))
  for (const trade of (data.transactions as FinancialTransaction[]).filter(item => item.deleted_at === null && item.assetTradeAllocation)) {
    if (!assetHoldingIds.has(trade.assetTradeAllocation!.holdingId)) {
      throw new TypeError('Varlık işlem hareketi yedekte bulunmayan bir portföy kaydına bağlı.')
    }
  }

  for (const holding of assetHoldingRows) {
    if (!holding.accountId) continue
    const custody = accountMap.get(holding.accountId)
    if (!custody || custody.deleted_at !== null || custody.archivedAt != null || custody.type === 'credit' || custody.openingBalance.currency === 'XAU') {
      throw new TypeError('Varlık saklama hesabı bulunamadı, etkin değil veya XAU/kredi hesabı. XAU hesapları ayrı portföy kaydıyla bağlanamaz.')
    }
  }
  const valuationIds = new Set<string>()
  validateRows<AssetValuation>(data.assetValuations, 'Varlık değerlemesi', row => {
    validateAssetValuation(row)
    if (!assetHoldingIds.has(row.holdingId)) throw new TypeError('Varlık değerlemesi yedekte var olmayan bir varlığa bağlı.')
    if (valuationIds.has(row.id)) throw new TypeError('Varlık değerlemesinde yinelenen kimlik var.')
    valuationIds.add(row.id)
  })
  const commitmentSourceKeys = new Set<string>()
  validateRows<FinancialObligation>(data.obligations, 'Ödeme', row => {
    validateMoney(row.amount, 'Ödeme')
    validateObligation(row)
    if (!row.origin || !row.sourceKey) throw new TypeError('Ödeme kaydının kaynak kimliği eksik.')
    const sourceKey = getPaymentCommitmentSourceKey(row)
    if (commitmentSourceKeys.has(sourceKey)) throw new TypeError('Yedekte aynı kaynak için birden fazla ödeme taahhüdü var: ' + sourceKey)
    commitmentSourceKeys.add(sourceKey)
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
    if (row.categoryId) { const category = categoryMap.get(row.categoryId); if (!category || category.kind !== row.kind) throw new TypeError('Tekrarlayan işlem kategorisi yedekte bulunamadı veya türü uyuşmuyor.') }
    const account = accountMap.get(row.accountId)
    if (!account || account.deleted_at !== null || (account.type === 'credit' && row.kind !== 'expense') || account.openingBalance.currency !== row.amount.currency) {
      throw new TypeError('Tekrarlayan işlem hesabı geçersiz.')
    }
    if (row.kind === 'transfer') {
      const destination = accountMap.get(row.destinationAccountId ?? '')
      if (!destination || destination.deleted_at !== null || destination.type === 'credit' || destination.openingBalance.currency !== row.amount.currency) {
        throw new TypeError('Tekrarlayan transfer hedef hesabı geçersiz.')
      }
    }
  })
  validateRows<ExchangeRate>(data.exchangeRates, 'Döviz kuru', validateExchangeRate)
  const statementRows = validateRows<CardStatementRecord>(data.cardStatements, 'Kart ekstresi', validateCardStatementRecord)
  const statementKeys = new Set<string>()
  const reconciledPaymentAmounts = new Map<string, number>()
  for (const statement of statementRows) {
    const account = accountMap.get(statement.accountId)
    if (!account || (statement.deleted_at === null && account.deleted_at !== null) || account.type !== 'credit' || account.openingBalance.currency !== statement.currency) throw new TypeError('Kart ekstresi hesabı yedekte bulunamadı veya para birimi uyuşmuyor.')
    if (statement.deleted_at === null) {
      const key = statement.accountId + ':' + statement.closingDate
      if (statementKeys.has(key)) throw new TypeError('Yedekte aynı kart ve kesim tarihi için yinelenen aktif ekstre var.')
      statementKeys.add(key)
    }
    for (const payment of statement.payments) {
      const ledger = transactionMap.get(payment.transactionId)
      if (!ledger || (statement.deleted_at === null && ledger.deleted_at !== null) || ledger.kind !== 'transfer' || ledger.destinationAccountId !== statement.accountId || ledger.amount.currency !== statement.currency || payment.amountMinorUnits > ledger.amount.minorUnits || ledger.occurredAt !== payment.paidAt) throw new TypeError('Kart ekstresi geri ödeme mutabakatı yedekteki defter işlemiyle uyuşmuyor.')
      if (statement.deleted_at === null) reconciledPaymentAmounts.set(payment.transactionId, (reconciledPaymentAmounts.get(payment.transactionId) ?? 0) + payment.amountMinorUnits)
    }
  }
  for (const [transactionId, allocated] of reconciledPaymentAmounts) {
    const ledger = transactionMap.get(transactionId)
    if (!ledger || allocated > ledger.amount.minorUnits) throw new TypeError('Yedekte bir geri ödeme transferine ayrılan ekstre toplamı transfer tutarını aşıyor.')
  }
  const installmentPaymentAmounts = new Map<string, number>()
  for (const purchase of transactionMap.values()) {
    if (purchase.deleted_at !== null || !purchase.installmentPlan) continue
    const card = accountMap.get(purchase.accountId)
    if (!card || card.type !== 'credit' || card.deleted_at !== null || card.archivedAt != null) throw new TypeError('Taksit planı yedekte etkin bir kredi kartı hesabına bağlı olmalı.')
    for (const part of purchase.installmentPlan.installments) {
      for (const allocation of part.payments ?? []) {
        const ledger = transactionMap.get(allocation.transactionId)
        const source = ledger ? accountMap.get(ledger.accountId) : undefined
        if (!ledger || ledger.deleted_at !== null || ledger.kind !== 'transfer' ||
            ledger.destinationAccountId !== card.id || ledger.amount.currency !== purchase.amount.currency ||
            ledger.occurredAt !== allocation.paidAt || !source || source.deleted_at !== null ||
            source.archivedAt != null || source.type === 'credit' ||
            source.openingBalance.currency !== purchase.amount.currency ||
            localDateString(new Date(ledger.occurredAt)) < part.dueOn) {
          throw new TypeError('Taksit ödeme eşleştirmesi yedekte aynı karta yapılmış geçerli bir geri ödeme transferi olmalı.')
        }
        const total = (installmentPaymentAmounts.get(allocation.transactionId) ?? 0) + allocation.amountMinorUnits
        if (!Number.isSafeInteger(total) || total > ledger.amount.minorUnits) {
          throw new TypeError('Yedekte bir geri ödeme transferine ayrılan taksit eşleştirmeleri transfer tutarını aşıyor.')
        }
        installmentPaymentAmounts.set(allocation.transactionId, total)
      }
    }
  }
  const ruleIds = new Set<string>()
  for (const value of data.categoryRules) {
    if (!isObject(value) || typeof value.id !== 'string' || !value.id.trim()) throw new TypeError('Kategorilendirme kuralı kimliği geçersiz.')
    validateCategoryRule(value as unknown as CategoryRule)
    const rule = value as unknown as CategoryRule
    const category = categoryMap.get(rule.categoryId)
    if (!category || category.kind !== rule.kind || category.archivedAt !== null || category.deleted_at !== null) throw new TypeError('Kategorilendirme kuralının kategorisi yedekte bulunamadı.')
    if (rule.accountId && !accountMap.has(rule.accountId)) throw new TypeError('Kategorilendirme kuralının hesabı yedekte bulunamadı.')
    if (ruleIds.has(rule.id)) throw new TypeError('Yedekte yinelenen kategorilendirme kuralı var.')
    ruleIds.add(rule.id)
  }
  const outboxIds = new Set<string>()
  for (const row of data.syncOutbox as SyncOutboxEntry[]) {
    if (!isObject(row) || typeof row.operationId !== 'string' || !row.operationId.trim() ||
      typeof row.recordType !== 'string' || !SYNCABLE_STORES.includes(row.recordType as SyncableStore) ||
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
  return backupValue as unknown as CompoundBackup
}

/**
 * Builds a read-only payment migration preview from a fully validated backup.
 * The preview never changes the backup or writes to the local database.
 */
export function buildBackupPaymentMigrationPreview(
  input: CompoundBackup,
  fromDate: string,
  throughDate: string
): PaymentCommitmentMigrationReport {
  const backup = validateCompoundBackup(input)
  return buildPaymentCommitmentMigrationReport({
    accounts: backup.data.accounts as FinancialAccount[],
    obligations: backup.data.obligations as PaymentCommitment[],
    statements: backup.data.cardStatements as CardStatementRecord[],
    debts: backup.data.debts as FinancialDebt[],
    transactions: backup.data.transactions as FinancialTransaction[],
    recurringTemplates: backup.data.recurringTransactions as RecurringTransaction[],
    fromDate,
    throughDate
  })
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
