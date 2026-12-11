import type { FinancialDebt } from '../../domain/debt'
import { validateDebt, validateDebtOriginationTransaction, validateDebtRepaymentTransaction } from '../../domain/debt'
import { markDeleted } from '../../domain/record'
import { getDatabase } from './db'
import { createSyncOutboxEntry } from '../sync/indexeddb-sync-outbox'

export class IndexedDbDebtRepository {
  async save(debt: FinancialDebt): Promise<void> {
    validateDebt(debt)
    const database = await getDatabase()
    const tx = database.transaction(['debts', 'transactions', 'syncOutbox'], 'readwrite')
    const transactions = tx.objectStore('transactions')
    const debtStore = tx.objectStore('debts')
    const [allDebts, allTransactions] = await Promise.all([debtStore.getAll(), transactions.getAll()])
    const transactionById = new Map(allTransactions.map(item => [item.id, item]))
    const candidateDebts = [...allDebts.filter(item => item.id !== debt.id && item.deleted_at === null), debt]
    const allocatedByTransaction = new Map<string, number>()
    for (const item of candidateDebts) {
      validateDebt(item)
      const origin = transactionById.get(item.originTransactionId)
      if (!origin) throw new TypeError('Borç başlangıç hareketi bulunamadı.')
      validateDebtOriginationTransaction(item, origin)
      for (const repayment of item.repayments) {
        const ledger = transactionById.get(repayment.transactionId)
        if (!ledger) throw new TypeError('Borç geri ödemesinin bağlı olduğu defter işlemi bulunamadı.')
        validateDebtRepaymentTransaction(item, repayment, ledger)
        const allocated = (allocatedByTransaction.get(repayment.transactionId) ?? 0) + repayment.amount.minorUnits
        if (!Number.isSafeInteger(allocated) || allocated > ledger.amount.minorUnits) {
          throw new RangeError('Bir defter işlemine bağlanan borç ödemeleri işlem tutarını aşamaz.')
        }
        allocatedByTransaction.set(repayment.transactionId, allocated)
      }
    }
    const previous = await debtStore.get(debt.id)
    await debtStore.put(debt)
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
