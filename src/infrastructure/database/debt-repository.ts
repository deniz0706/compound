import type { FinancialDebt } from '../../domain/debt'
import { validateDebt } from '../../domain/debt'
import { markDeleted } from '../../domain/record'
import { getDatabase } from './db'
import { createSyncOutboxEntry } from '../sync/indexeddb-sync-outbox'

export class IndexedDbDebtRepository {
  async save(debt: FinancialDebt): Promise<void> {
    validateDebt(debt)
    const database = await getDatabase()
    const tx = database.transaction(['debts', 'transactions', 'syncOutbox'], 'readwrite')
    const transactions = tx.objectStore('transactions')
    for (const repayment of debt.repayments) {
      const transaction = await transactions.get(repayment.transactionId)
      if (!transaction || transaction.deleted_at !== null || transaction.amount.currency !== debt.principal.currency) {
        throw new TypeError('Borç geri ödemesi etkin ve aynı para biriminde bir defter işlemine bağlanmalı.')
      }
    }
    const store = tx.objectStore('debts')
    const previous = await store.get(debt.id)
    await store.put(debt)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('debts', debt, previous))
    await tx.done
  }

  async findActive(): Promise<FinancialDebt[]> {
    const database = await getDatabase()
    return (await database.getAll('debts'))
      .filter(item => item.deleted_at === null)
      .sort((a, b) => (a.dueOn ?? '9999-12-31').localeCompare(b.dueOn ?? '9999-12-31') || a.title.localeCompare(b.title, 'tr'))
  }

  async softDelete(id: string, now = new Date()): Promise<void> {
    const database = await getDatabase()
    const tx = database.transaction(['debts', 'syncOutbox'], 'readwrite')
    const store = tx.objectStore('debts')
    const debt = await store.get(id)
    if (!debt || debt.deleted_at !== null) { await tx.done; return }
    const deleted = markDeleted(debt, now)
    await store.put(deleted)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('debts', deleted, debt, now))
    await tx.done
  }
}
