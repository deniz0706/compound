import type { FinancialTransaction } from '../../domain/transaction'
import { validateTransaction } from '../../domain/transaction'
import { calculateAccountBalance } from '../../domain/account'
import { markDeleted } from '../../domain/record'
import { getDatabase } from './db'
import { createSyncOutboxEntry } from '../sync/indexeddb-sync-outbox'

export interface TransactionRepository {
  save(transaction: FinancialTransaction): Promise<void>
  findActive(): Promise<FinancialTransaction[]>
  findById(id: string): Promise<FinancialTransaction | undefined>
  softDelete(id: string, now?: Date): Promise<void>
}

export class IndexedDbTransactionRepository implements TransactionRepository {
  async save(transaction: FinancialTransaction): Promise<void> {
    if (transaction.debtAllocation) throw new TypeError('Borç bağlantılı hareketleri borç deposu üzerinden kaydet.')
    if (transaction.assetTradeAllocation) throw new TypeError('Varlık işlem hareketleri atomik varlık işlem deposu üzerinden kaydedilmelidir.')
    validateTransaction(transaction)
    const database = await getDatabase()
    const tx = database.transaction(['accounts', 'categories', 'transactions', 'syncOutbox'], 'readwrite')
    const accounts = tx.objectStore('accounts')
    const source = await accounts.get(transaction.accountId)
    if (!source || source.deleted_at !== null || source.archivedAt != null) throw new TypeError('İşlem hesabı bulunamadı veya arşivlenmiş.')
    if (source.openingBalance.currency !== transaction.amount.currency) throw new TypeError('İşlem ve hesap para birimleri eşleşmiyor.')
    if (transaction.splits) {
      for (const split of transaction.splits) {
        if (!split.categoryId) continue
        const category = await tx.objectStore('categories').get(split.categoryId)
        if (!category || category.deleted_at !== null || category.kind !== transaction.kind) throw new TypeError('Bölünmüş işlem kategorisi bulunamadı veya türü eşleşmiyor.')
      }
    }
    if (transaction.categoryId) {
      const category = await tx.objectStore('categories').get(transaction.categoryId)
      if (!category || category.deleted_at !== null || category.kind !== (transaction.kind === 'income' ? 'income' : 'expense')) throw new TypeError('İşlem kategorisi bulunamadı veya işlem türüyle eşleşmiyor.')
    }
    if (transaction.kind === 'transfer') {
      const destination = await accounts.get(transaction.destinationAccountId!)
      if (!destination || destination.deleted_at !== null || destination.archivedAt != null) throw new TypeError('Transfer hedef hesabı bulunamadı veya arşivlenmiş.')
      if (destination.openingBalance.currency !== transaction.amount.currency) throw new TypeError('Transfer tutarı ve hedef hesap para birimleri eşleşmiyor.')
    }
    const store = tx.objectStore('transactions')
    const previous = await store.get(transaction.id)
    if (previous?.assetTradeAllocation) throw new TypeError('Bağlantılı varlık işlem hareketleri genel düzenleme ile değiştirilemez.')
    await store.put(transaction)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('transactions', transaction, previous))
    await tx.done
  }

  async saveTransfers(transfers: FinancialTransaction[]): Promise<void> {
    if (transfers.length === 0) return
    for (const transfer of transfers) { validateTransaction(transfer); if (transfer.kind !== 'transfer') throw new TypeError('Only transfer transactions can be saved in a transfer batch.') }
    const database = await getDatabase()
    const tx = database.transaction(['accounts', 'transactions', 'syncOutbox'], 'readwrite')
    const accountStore = tx.objectStore('accounts'), transactionStore = tx.objectStore('transactions')
    const [allAccounts, existingTransactions] = await Promise.all([accountStore.getAll(), transactionStore.getAll()])
    const activeAccounts = new Map(allAccounts.filter(account => account.deleted_at === null && account.archivedAt == null).map(account => [account.id, account]))
    const outgoing = new Map<string, number>()
    for (const transfer of transfers) {
      const source = activeAccounts.get(transfer.accountId), destination = activeAccounts.get(transfer.destinationAccountId!)
      if (!source || !destination) throw new TypeError('Transfer accounts must both exist and be active.')
      if (source.type === 'credit' || destination.type === 'credit') throw new TypeError('Goal allocation transfers require non-credit accounts.')
      if (source.openingBalance.currency !== transfer.amount.currency || destination.openingBalance.currency !== transfer.amount.currency) throw new TypeError('Transfer amount and both accounts must use the same currency.')
      const next = (outgoing.get(source.id) ?? 0) + transfer.amount.minorUnits
      if (!Number.isSafeInteger(next)) throw new RangeError('Transfer total exceeds the safe integer range.')
      outgoing.set(source.id, next)
    }
    for (const [sourceId, total] of outgoing) {
      const source = activeAccounts.get(sourceId)!
      if (calculateAccountBalance(source, existingTransactions) < total) throw new RangeError('Source account does not have enough available balance for these transfers.')
    }
    const outbox = tx.objectStore('syncOutbox')
    for (const transfer of transfers) { await transactionStore.add(transfer); await outbox.add(createSyncOutboxEntry('transactions', transfer, undefined)) }
    await tx.done
  }

  async saveMany(items: FinancialTransaction[], requireNewIds = false): Promise<void> {
    if (items.length === 0) return
    for (const item of items) {
      if (item.debtAllocation) throw new TypeError('Borç bağlantılı hareketler toplu işlem veya ekstre içe aktarma ile kaydedilemez.')
      if (item.assetTradeAllocation) throw new TypeError('Varlık işlem hareketleri toplu işlem veya ekstre içe aktarma ile kaydedilemez.')
      validateTransaction(item)
    }
    const database = await getDatabase()
    const tx = database.transaction(['accounts', 'categories', 'transactions', 'syncOutbox'], 'readwrite')
    try {
      const accounts = tx.objectStore('accounts'), categories = tx.objectStore('categories'), store = tx.objectStore('transactions'), outbox = tx.objectStore('syncOutbox')
      const batchHashes = new Set<string>()
      for (const item of items) {
        const account = await accounts.get(item.accountId)
        if (!account || account.deleted_at !== null || account.archivedAt != null || account.openingBalance.currency !== item.amount.currency) throw new TypeError('İşlem hesabı bulunamadı, arşivlenmiş veya para birimi eşleşmiyor.')
        if (item.splits) {
          for (const split of item.splits) {
            if (!split.categoryId) continue
            const category = await categories.get(split.categoryId)
            if (!category || category.deleted_at !== null || category.kind !== item.kind) throw new TypeError('Bölünmüş işlem kategorisi bulunamadı veya türü eşleşmiyor.')
          }
        }
        if (item.categoryId) {
          const category = await categories.get(item.categoryId)
          if (!category || category.deleted_at !== null || category.kind !== (item.kind === 'income' ? 'income' : 'expense')) throw new TypeError('İşlem kategorisi bulunamadı veya türü eşleşmiyor.')
        }
        if (item.kind === 'transfer') {
          const destination = await accounts.get(item.destinationAccountId!)
          if (!destination || destination.deleted_at !== null || destination.archivedAt != null || destination.openingBalance.currency !== item.amount.currency) throw new TypeError('Transfer hedef hesabı bulunamadı veya para birimi eşleşmiyor.')
        }
        if (item.importHash) {
          if (batchHashes.has(item.importHash)) throw new TypeError('İçe aktarma dosyasında yinelenen satır bulundu.')
          batchHashes.add(item.importHash)
          const existing = await store.getAll()
          if (existing.some(row => row.deleted_at === null && row.importHash === item.importHash)) throw new TypeError('Bu ekstre satırı daha önce içe aktarılmış.')
        }
        const previous = await store.get(item.id)
        if (previous?.assetTradeAllocation) throw new TypeError('Bağlantılı varlık işlem hareketleri toplu düzenleme ile değiştirilemez.')
        if (requireNewIds && previous) throw new TypeError('İçe aktarma işlem kimliği zaten mevcut.')
        await store.put(item)
        await outbox.add(createSyncOutboxEntry('transactions', item, previous))
      }
      await tx.done
    } catch (error) {
      try { tx.abort() } catch { /* Already inactive. */ }
      try { await tx.done } catch { /* Preserve original error. */ }
      throw error
    }
  }

  async importBatch(items: FinancialTransaction[]): Promise<void> {
    if (items.some(item => !item.importBatchId || !item.importHash)) throw new TypeError('İçe aktarma kayıtlarında batch ID ve hash gerekli.')
    await this.saveMany(items, true)
  }

  async undoImportBatch(batchId: string, now = new Date()): Promise<number> {
    if (!batchId.trim()) throw new TypeError('İçe aktarma grubu kimliği gerekli.')
    const database = await getDatabase()
    const tx = database.transaction(['transactions', 'syncOutbox'], 'readwrite')
    const store = tx.objectStore('transactions'), outbox = tx.objectStore('syncOutbox')
    const rows = (await store.getAll()).filter(item => item.importBatchId === batchId && item.deleted_at === null)
    if (rows.some(item => item.assetTradeAllocation)) throw new TypeError('Varlık işlem hareketleri içe aktarma geri alımıyla silinemez.')
    for (const item of rows) {
      const deleted = markDeleted(item, now)
      await store.put(deleted)
      await outbox.add(createSyncOutboxEntry('transactions', deleted, item, now))
    }
    await tx.done
    return rows.length
  }

  async findActive(): Promise<FinancialTransaction[]> {
    const database = await getDatabase()
    return (await database.getAll('transactions')).filter(item => item.deleted_at === null).sort((a,b)=>b.occurredAt.localeCompare(a.occurredAt))
  }

  async findById(id: string): Promise<FinancialTransaction | undefined> {
    const database = await getDatabase()
    return database.get('transactions', id)
  }

  async softDelete(id: string, now = new Date()): Promise<void> {
    const database = await getDatabase()
    const tx = database.transaction(['transactions', 'syncOutbox'], 'readwrite')
    const store = tx.objectStore('transactions'), transaction = await store.get(id)
    if (!transaction || transaction.deleted_at !== null) { await tx.done; return }
    if (transaction.debtAllocation) throw new TypeError('Borç bağlantılı hareket silinemez; borç kaydını geri ödemelerle kapat.')
    if (transaction.assetTradeAllocation) throw new TypeError('Varlık işlem hareketleri tek başına silinemez; atomik düzeltme işlemi kullanılmalıdır.')
    const deleted = markDeleted(transaction, now)
    await store.put(deleted)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('transactions', deleted, transaction, now))
    await tx.done
  }
}