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
    validateTransaction(transaction)
    const database = await getDatabase()
    const tx = database.transaction(['accounts', 'categories', 'transactions', 'syncOutbox'], 'readwrite')
    const accounts = tx.objectStore('accounts')
    const source = await accounts.get(transaction.accountId)
    if (!source || source.deleted_at !== null) throw new TypeError('İşlem hesabı bulunamadı veya etkin değil.')
    if (source.openingBalance.currency !== transaction.amount.currency) throw new TypeError('İşlem ve hesap para birimleri eşleşmiyor.')
    if (transaction.categoryId) {
      const category = await tx.objectStore('categories').get(transaction.categoryId)
      if (!category || category.deleted_at !== null || category.kind !== (transaction.kind === 'income' ? 'income' : 'expense')) {
        throw new TypeError('İşlem kategorisi bulunamadı veya işlem türüyle eşleşmiyor.')
      }
    }
    if (transaction.kind === 'transfer') {
      const destination = await accounts.get(transaction.destinationAccountId!)
      if (!destination || destination.deleted_at !== null) throw new TypeError('Transfer hedef hesabı bulunamadı veya etkin değil.')
      if (destination.openingBalance.currency !== transaction.amount.currency) throw new TypeError('Transfer tutarı ve hedef hesap para birimleri eşleşmiyor.')
    }
    const transactionStore = tx.objectStore('transactions')
    const previous = await transactionStore.get(transaction.id)
    const entry = createSyncOutboxEntry('transactions', transaction, previous)
    await transactionStore.put(transaction)
    await tx.objectStore('syncOutbox').add(entry)
    await tx.done
  }

  /** Persist a group of goal-allocation transfers atomically after validating account ownership, currency, and available source balances. */
  async saveTransfers(transfers: FinancialTransaction[]): Promise<void> {
    if (transfers.length === 0) return
    for (const transfer of transfers) {
      validateTransaction(transfer)
      if (transfer.kind !== 'transfer') throw new TypeError('Only transfer transactions can be saved in a transfer batch.')
    }
    const database = await getDatabase()
    const tx = database.transaction(['accounts', 'transactions', 'syncOutbox'], 'readwrite')
    const accountStore = tx.objectStore('accounts')
    const transactionStore = tx.objectStore('transactions')
    const [allAccounts, existingTransactions] = await Promise.all([accountStore.getAll(), transactionStore.getAll()])
    const activeAccounts = new Map(allAccounts.filter(account => account.deleted_at === null).map(account => [account.id, account]))
    const outgoing = new Map<string, number>()
    for (const transfer of transfers) {
      const source = activeAccounts.get(transfer.accountId)
      const destination = activeAccounts.get(transfer.destinationAccountId!)
      if (!source || !destination) throw new TypeError('Transfer accounts must both exist and be active.')
      if (source.type === 'credit' || destination.type === 'credit') throw new TypeError('Goal allocation transfers require non-credit accounts.')
      if (source.openingBalance.currency !== transfer.amount.currency || destination.openingBalance.currency !== transfer.amount.currency) {
        throw new TypeError('Transfer amount and both accounts must use the same currency.')
      }
      const next = (outgoing.get(source.id) ?? 0) + transfer.amount.minorUnits
      if (!Number.isSafeInteger(next)) throw new RangeError('Transfer total exceeds the safe integer range.')
      outgoing.set(source.id, next)
    }
    for (const [sourceId, total] of outgoing) {
      const source = activeAccounts.get(sourceId)!
      const balance = calculateAccountBalance(source, existingTransactions)
      if (balance < total) throw new RangeError('Source account does not have enough available balance for these transfers.')
    }
    const outbox = tx.objectStore('syncOutbox')
    for (const transfer of transfers) {
      const previous = await transactionStore.get(transfer.id)
      const entry = createSyncOutboxEntry('transactions', transfer, previous)
      await transactionStore.add(transfer)
      await outbox.add(entry)
    }
    await tx.done
  }

  /** Saves a group of categorized transactions and sync outbox entries in one IndexedDB transaction. */
  async saveMany(items: FinancialTransaction[]): Promise<void> {
    if (items.length === 0) return
    for (const item of items) validateTransaction(item)
    const database = await getDatabase()
    const tx = database.transaction(['accounts', 'categories', 'transactions', 'syncOutbox'], 'readwrite')
    try {
      const accounts = tx.objectStore('accounts')
      const categories = tx.objectStore('categories')
      const store = tx.objectStore('transactions')
      const outbox = tx.objectStore('syncOutbox')
      for (const item of items) {
        const account = await accounts.get(item.accountId)
        if (!account || account.deleted_at !== null || account.openingBalance.currency !== item.amount.currency) {
          throw new TypeError('İşlem hesabı bulunamadı veya para birimi eşleşmiyor.')
        }
        if (item.categoryId) {
          const category = await categories.get(item.categoryId)
          if (!category || category.deleted_at !== null || category.kind !== (item.kind === 'income' ? 'income' : 'expense')) {
            throw new TypeError('İşlem kategorisi bulunamadı veya türü eşleşmiyor.')
          }
        }
        if (item.kind === 'transfer') {
          const destination = await accounts.get(item.destinationAccountId!)
          if (!destination || destination.deleted_at !== null || destination.openingBalance.currency !== item.amount.currency) {
            throw new TypeError('Transfer hedef hesabı bulunamadı veya para birimi eşleşmiyor.')
          }
        }
        const previous = await store.get(item.id)
        await store.put(item)
        await outbox.add(createSyncOutboxEntry('transactions', item, previous))
      }
      await tx.done
    } catch (error) {
      try { tx.abort() } catch { /* The transaction may already be inactive. */ }
      try { await tx.done } catch { /* Preserve the original validation or storage error. */ }
      throw error
    }
  }

  async findActive(): Promise<FinancialTransaction[]> {
    const database = await getDatabase()
    const all = await database.getAll('transactions')
    return all
      .filter(transaction => transaction.deleted_at === null)
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
  }

  async findById(id: string): Promise<FinancialTransaction | undefined> {
    const database = await getDatabase()
    return database.get('transactions', id)
  }

  async softDelete(id: string, now = new Date()): Promise<void> {
    const database = await getDatabase()
    const tx = database.transaction(['transactions', 'syncOutbox'], 'readwrite')
    const store = tx.objectStore('transactions')
    const transaction = await store.get(id)
    if (!transaction || transaction.deleted_at !== null) {
      await tx.done
      return
    }
    const deleted = markDeleted(transaction, now)
    const entry = createSyncOutboxEntry('transactions', deleted, transaction, now)
    await store.put(deleted)
    await tx.objectStore('syncOutbox').add(entry)
    await tx.done
  }
}
