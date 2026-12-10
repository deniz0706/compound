import type { FinancialTransaction } from '../../domain/transaction'
import { validateTransaction } from '../../domain/transaction'
import { calculateAccountBalance } from '../../domain/account'
import { markDeleted } from '../../domain/record'
import { getDatabase } from './db'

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
    const tx = database.transaction(['accounts', 'transactions'], 'readwrite')
    const accounts = tx.objectStore('accounts')
    const source = await accounts.get(transaction.accountId)
    if (!source || source.deleted_at !== null) throw new TypeError('İşlem hesabı bulunamadı veya etkin değil.')
    if (source.openingBalance.currency !== transaction.amount.currency) throw new TypeError('İşlem ve hesap para birimleri eşleşmiyor.')
    if (transaction.kind === 'transfer') {
      const destination = await accounts.get(transaction.destinationAccountId!)
      if (!destination || destination.deleted_at !== null) throw new TypeError('Transfer hedef hesabı bulunamadı veya etkin değil.')
      if (destination.openingBalance.currency !== transaction.amount.currency) throw new TypeError('Transfer tutarı ve hedef hesap para birimleri eşleşmiyor.')
    }
    await tx.objectStore('transactions').put(transaction)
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
    const tx = database.transaction(['accounts', 'transactions'], 'readwrite')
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
    for (const transfer of transfers) await transactionStore.add(transfer)
    await tx.done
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
    const transaction = await database.get('transactions', id)
    if (!transaction || transaction.deleted_at !== null) return
    await database.put('transactions', markDeleted(transaction, now))
  }
}
