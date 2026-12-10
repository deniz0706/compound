import type { FinancialAccount } from '../../domain/account'
import { validateAccount } from '../../domain/account'
import { markDeleted } from '../../domain/record'
import { persistLocalMutation } from '../sync/indexeddb-sync-outbox'
import { getDatabase } from './db'

export class IndexedDbAccountRepository {
  async save(account: FinancialAccount): Promise<void> {
    validateAccount(account)
    const database = await getDatabase()
    await persistLocalMutation('accounts', account)
  }

  async findActive(): Promise<FinancialAccount[]> {
    const database = await getDatabase()
    return (await database.getAll('accounts'))
      .filter(account => account.deleted_at === null)
      .sort((a, b) => a.name.localeCompare(b.name, 'tr'))
  }

  async softDelete(id: string, now = new Date()): Promise<void> {
    const database = await getDatabase()
    const tx = database.transaction(['accounts', 'transactions', 'obligations', 'capitalGoals', 'recurringTransactions'], 'readwrite')
    const accounts = tx.objectStore('accounts')
    const account = await accounts.get(id)
    if (!account || account.deleted_at !== null) {
      await tx.done
      return
    }
    const [transactions, obligations, goals, recurring] = await Promise.all([
      tx.objectStore('transactions').getAll(),
      tx.objectStore('obligations').getAll(),
      tx.objectStore('capitalGoals').getAll(),
      tx.objectStore('recurringTransactions').getAll()
    ])
    const referenced =
      transactions.some(item => item.deleted_at === null && (item.accountId === id || item.destinationAccountId === id)) ||
      obligations.some(item => item.deleted_at === null && item.accountId === id) ||
      goals.some(item => item.deleted_at === null && item.accountId === id) ||
      recurring.some(item => item.deleted_at === null && item.accountId === id)
    if (referenced) throw new TypeError('Bu hesap aktif finansal kayıtlara bağlı. Önce bağlı kayıtları kaldır veya başka hesaba taşı.')
    await accounts.put(markDeleted(account, now))
    await tx.done
  }
}
