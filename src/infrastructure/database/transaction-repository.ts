import type { FinancialTransaction } from '../../domain/transaction'
import { validateTransaction } from '../../domain/transaction'
import { getDatabase } from './db'

export interface TransactionRepository {
  save(transaction: FinancialTransaction): Promise<void>
  findActive(): Promise<FinancialTransaction[]>
  findById(id: string): Promise<FinancialTransaction | undefined>
}

export class IndexedDbTransactionRepository implements TransactionRepository {
  async save(transaction: FinancialTransaction): Promise<void> {
    validateTransaction(transaction)
    const database = await getDatabase()
    await database.put('transactions', transaction)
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
}