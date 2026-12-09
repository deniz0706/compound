import type { FinancialAccount } from '../../domain/account'
import { validateAccount } from '../../domain/account'
import { markDeleted } from '../../domain/record'
import { getDatabase } from './db'

export class IndexedDbAccountRepository {
  async save(account: FinancialAccount): Promise<void> {
    validateAccount(account)
    const database = await getDatabase()
    await database.put('accounts', account)
  }

  async findActive(): Promise<FinancialAccount[]> {
    const database = await getDatabase()
    return (await database.getAll('accounts'))
      .filter(account => account.deleted_at === null)
      .sort((a, b) => a.name.localeCompare(b.name, 'tr'))
  }

  async softDelete(id: string, now = new Date()): Promise<void> {
    const database = await getDatabase()
    const account = await database.get('accounts', id)
    if (!account || account.deleted_at !== null) return
    await database.put('accounts', markDeleted(account, now))
  }
}