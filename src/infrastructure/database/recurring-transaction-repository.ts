import type { RecurringTransaction } from '../../domain/recurring-transaction'
import { advanceRecurringTemplate, validateRecurringTransaction } from '../../domain/recurring-transaction'
import type { FinancialTransaction } from '../../domain/transaction'
import { validateTransaction } from '../../domain/transaction'
import { markDeleted } from '../../domain/record'
import { getDatabase } from './db'
import { createSyncOutboxEntry } from '../sync/indexeddb-sync-outbox'

export class IndexedDbRecurringTransactionRepository {
  async save(item: RecurringTransaction): Promise<void> {
    validateRecurringTransaction(item)
    const db = await getDatabase()
    const tx = db.transaction(['accounts', 'categories', 'recurringTransactions', 'syncOutbox'], 'readwrite')
    const account = await tx.objectStore('accounts').get(item.accountId)
    if (!account || account.deleted_at !== null || account.archivedAt != null || (account.type === 'credit' && item.kind !== 'expense')) throw new TypeError('Kredi kartı hesabı yalnızca tekrarlayan gider için kullanılabilir.')
    if (account.openingBalance.currency !== item.amount.currency) throw new TypeError('Recurring currency must match account currency.')
    if (item.kind === 'transfer') {
      const destination = await tx.objectStore('accounts').get(item.destinationAccountId!)
      if (!destination || destination.deleted_at !== null || destination.archivedAt != null || destination.type === 'credit' || destination.openingBalance.currency !== item.amount.currency) {
        throw new TypeError('Recurring transfer destination must be an active same-currency non-credit account.')
      }
    }
    if (item.categoryId) {
      const category = await tx.objectStore('categories').get(item.categoryId)
      if (!category || category.deleted_at !== null || category.kind !== item.kind) throw new TypeError('Recurring category is missing or has the wrong type.')
    }
    const store = tx.objectStore('recurringTransactions')
    const previous = await store.get(item.id)
    await store.put(item)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('recurringTransactions', item, previous))
    await tx.done
  }

  async findActive(): Promise<RecurringTransaction[]> {
    const db = await getDatabase()
    return (await db.getAll('recurringTransactions'))
      .filter(item => item.deleted_at === null)
      .sort((a, b) => a.nextDueOn.localeCompare(b.nextDueOn))
  }

  async recordNextDue(id: string, transaction: FinancialTransaction): Promise<void> {
    validateTransaction(transaction)
    const db = await getDatabase()
    const tx = db.transaction(['accounts', 'categories', 'recurringTransactions', 'transactions', 'syncOutbox'], 'readwrite')
    const templates = tx.objectStore('recurringTransactions')
    const transactions = tx.objectStore('transactions')
    const item = await templates.get(id)
    if (!item || item.deleted_at !== null || item.status !== 'active') throw new TypeError('Recurring template is not active.')
    if (transaction.recurringTemplateId !== id || transaction.recurringOccurrenceDate !== item.nextDueOn) throw new TypeError('Occurrence does not match the next due date.')
    const source = await tx.objectStore('accounts').get(item.accountId)
    if (!source || source.deleted_at !== null || source.archivedAt != null || source.openingBalance.currency !== item.amount.currency || (source.type === 'credit' && item.kind !== 'expense')) throw new TypeError('Recurring source account is invalid.')
    if (item.kind === 'transfer') {
      const destination = await tx.objectStore('accounts').get(item.destinationAccountId!)
      if (!destination || destination.deleted_at !== null || destination.type === 'credit' || destination.openingBalance.currency !== item.amount.currency) throw new TypeError('Recurring transfer destination is invalid.')
    }
    if (transaction.kind !== item.kind || transaction.accountId !== item.accountId ||
      transaction.destinationAccountId !== (item.destinationAccountId ?? null) ||
      transaction.amount.minorUnits !== item.amount.minorUnits || transaction.amount.currency !== item.amount.currency ||
      transaction.categoryId !== (item.kind === 'transfer' ? null : item.categoryId)) throw new TypeError('Generated transaction does not match its template.')
    if (item.categoryId) {
      const category = await tx.objectStore('categories').get(item.categoryId)
      if (!category || category.deleted_at !== null || category.kind !== item.kind) throw new TypeError('Recurring category is missing or has the wrong type.')
    }
    if ((await transactions.getAll()).some(existing => existing.recurringTemplateId === id && existing.recurringOccurrenceDate === item.nextDueOn && existing.deleted_at === null)) {
      throw new TypeError('This occurrence was already recorded.')
    }
    const nextTemplate = advanceRecurringTemplate(item)
    await transactions.add(transaction)
    await templates.put(nextTemplate)
    const outbox = tx.objectStore('syncOutbox')
    await outbox.add(createSyncOutboxEntry('transactions', transaction, undefined))
    await outbox.add(createSyncOutboxEntry('recurringTransactions', nextTemplate, item))
    await tx.done
  }

  async skipNextDue(id: string): Promise<void> {
    const db = await getDatabase()
    const tx = db.transaction(['recurringTransactions', 'syncOutbox'], 'readwrite')
    const store = tx.objectStore('recurringTransactions')
    const item = await store.get(id)
    if (!item || item.deleted_at !== null || item.status !== 'active') throw new TypeError('Recurring template is not active.')
    const next = advanceRecurringTemplate(item)
    await store.put(next)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('recurringTransactions', next, item))
    await tx.done
  }

  async softDelete(id: string, now = new Date()): Promise<void> {
    const db = await getDatabase()
    const tx = db.transaction(['recurringTransactions', 'syncOutbox'], 'readwrite')
    const store = tx.objectStore('recurringTransactions')
    const item = await store.get(id)
    if (!item || item.deleted_at !== null) { await tx.done; return }
    const deleted = markDeleted(item, now)
    await store.put(deleted)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('recurringTransactions', deleted, item, now))
    await tx.done
  }
}
