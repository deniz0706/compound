import type { FinancialAccount } from '../../domain/account'
import { validateAccount } from '../../domain/account'
import { markDeleted } from '../../domain/record'
import { createSyncOutboxEntry, persistLocalMutation } from '../sync/indexeddb-sync-outbox'
import { getDatabase } from './db'

export class IndexedDbAccountRepository {
  async save(account: FinancialAccount): Promise<void> {
    validateAccount(account)
    await persistLocalMutation('accounts', account)
  }

  async findActive(): Promise<FinancialAccount[]> {
    const database = await getDatabase()
    return (await database.getAll('accounts'))
      .filter(account => account.deleted_at === null && account.archivedAt == null)
      .sort((a, b) => a.name.localeCompare(b.name, 'tr'))
  }

  async findAll(): Promise<FinancialAccount[]> {
    const database = await getDatabase()
    return (await database.getAll('accounts')).filter(account => account.deleted_at === null)
  }

  /** Archives without deleting history or breaking transaction references. */
  async archive(id: string, now = new Date()): Promise<void> {
    const database = await getDatabase()
    const tx = database.transaction(['accounts', 'recurringTransactions', 'syncOutbox'], 'readwrite')
    const store = tx.objectStore('accounts')
    const account = await store.get(id)
    if (!account || account.deleted_at !== null || account.archivedAt != null) { await tx.done; return }
    const archived = { ...account, archivedAt: now.toISOString(), updated_at: now.toISOString() }
    await store.put(archived)
    const outbox = tx.objectStore('syncOutbox')
    await outbox.add(createSyncOutboxEntry('accounts', archived, account, now))
    const recurringStore = tx.objectStore('recurringTransactions')
    const recurring = await recurringStore.getAll()
    for (const item of recurring) {
      if (item.deleted_at === null && item.status === 'active' && (item.accountId === id || item.destinationAccountId === id)) {
        const paused = { ...item, status: 'paused' as const, updated_at: now.toISOString() }
        await recurringStore.put(paused)
        await outbox.add(createSyncOutboxEntry('recurringTransactions', paused, item, now))
      }
    }
    await tx.done
  }

  async unarchive(id: string, now = new Date()): Promise<void> {
    const database = await getDatabase()
    const tx = database.transaction(['accounts', 'syncOutbox'], 'readwrite')
    const store = tx.objectStore('accounts')
    const account = await store.get(id)
    if (!account || account.deleted_at !== null || account.archivedAt == null) { await tx.done; return }
    const restored = { ...account, archivedAt: null, updated_at: now.toISOString() }
    await store.put(restored)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('accounts', restored, account, now))
    await tx.done
  }

  /** Physical-history deletion remains guarded; use archive for normal account closure. */
  async softDelete(id: string, now = new Date()): Promise<void> {
    const database = await getDatabase()
    const tx = database.transaction(['accounts', 'transactions', 'obligations', 'capitalGoals', 'recurringTransactions', 'cardStatements', 'syncOutbox'], 'readwrite')
    const accounts = tx.objectStore('accounts')
    const account = await accounts.get(id)
    if (!account || account.deleted_at !== null) { await tx.done; return }
    const [transactions, obligations, goals, recurring, statements] = await Promise.all([
      tx.objectStore('transactions').getAll(), tx.objectStore('obligations').getAll(),
      tx.objectStore('capitalGoals').getAll(), tx.objectStore('recurringTransactions').getAll(), tx.objectStore('cardStatements').getAll()
    ])
    const referenced =
      transactions.some(item => item.deleted_at === null && (item.accountId === id || item.destinationAccountId === id)) ||
      obligations.some(item => item.deleted_at === null && item.accountId === id) ||
      goals.some(item => item.deleted_at === null && item.accountId === id) ||
      recurring.some(item => item.deleted_at === null && item.accountId === id) ||
      statements.some(item => item.deleted_at === null && item.accountId === id)
    if (referenced) throw new TypeError('Bu hesap aktif finansal kayıtlara bağlı. Silmek yerine arşivleyebilirsin.')
    const deleted = markDeleted(account, now)
    await accounts.put(deleted)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('accounts', deleted, account, now))
    await tx.done
  }

  /** Permanently removes an account from totals and tombstones all records tied to it. */
  async deletePermanently(id: string, now = new Date()): Promise<void> {
    const database = await getDatabase()
    const tx = database.transaction(['accounts', 'transactions', 'obligations', 'capitalGoals', 'recurringTransactions', 'cardStatements', 'syncOutbox'], 'readwrite')
    const accounts = tx.objectStore('accounts')
    const account = await accounts.get(id)
    if (!account || account.deleted_at !== null) { await tx.done; return }
    const outbox = tx.objectStore('syncOutbox')
    const accountDeleted = markDeleted(account, now)
    await accounts.put(accountDeleted)
    await outbox.add(createSyncOutboxEntry('accounts', accountDeleted, account, now))

    const linkedStores = [
      { name: 'transactions' as const, matches: (item: { accountId?: string | null; destinationAccountId?: string | null }) => item.accountId === id || item.destinationAccountId === id },
      { name: 'obligations' as const, matches: (item: { accountId?: string | null; destinationAccountId?: string | null }) => item.accountId === id },
      { name: 'capitalGoals' as const, matches: (item: { accountId?: string | null; destinationAccountId?: string | null }) => item.accountId === id },
      { name: 'recurringTransactions' as const, matches: (item: { accountId?: string | null; destinationAccountId?: string | null }) => item.accountId === id || item.destinationAccountId === id },
      { name: 'cardStatements' as const, matches: (item: { accountId?: string | null }) => item.accountId === id }
    ]
    for (const linked of linkedStores) {
      const store = tx.objectStore(linked.name)
      const rows = await store.getAll()
      for (const row of rows) {
        if (row.deleted_at !== null || !linked.matches(row)) continue
        const deleted = markDeleted(row, now)
        await store.put(deleted)
        await outbox.add(createSyncOutboxEntry(linked.name, deleted, row, now))
      }
    }
    await tx.done
  }

}
