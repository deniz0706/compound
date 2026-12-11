import type { FinancialDebt, DebtRepayment } from '../../domain/debt'
import type { FinancialTransaction } from '../../domain/transaction'
import { validateTransaction } from '../../domain/transaction'
import { validateDebt, validateDebtOriginationTransaction, validateDebtRepaymentTransaction } from '../../domain/debt'
import { markDeleted } from '../../domain/record'
import { getDatabase } from './db'
import { createSyncOutboxEntry } from '../sync/indexeddb-sync-outbox'

export class IndexedDbDebtRepository {

  async createWithOrigination(debt: FinancialDebt, origin: FinancialTransaction): Promise<void> {
    validateDebt(debt)
    validateTransaction(origin)
    validateDebtOriginationTransaction(debt, origin)
    const database = await getDatabase()
    const tx = database.transaction(['debts', 'transactions', 'accounts', 'categories', 'syncOutbox'], 'readwrite')
    const account = await tx.objectStore('accounts').get(origin.accountId)
    if (!account || account.deleted_at !== null || account.archivedAt != null || account.type === 'credit' || account.openingBalance.currency !== origin.amount.currency) {
      throw new TypeError('Borç başlangıç hareketi etkin, kredi kartı olmayan ve aynı para biriminde bir hesaba bağlı olmalı.')
    }
    if (origin.categoryId) {
      const category = await tx.objectStore('categories').get(origin.categoryId)
      if (!category || category.deleted_at !== null || category.kind !== origin.kind) throw new TypeError('Borç başlangıç kategorisi işlem türüyle eşleşmiyor.')
    }
    const debtStore = tx.objectStore('debts')
    const transactionStore = tx.objectStore('transactions')
    if (await debtStore.get(debt.id)) throw new TypeError('Borç kaydı zaten mevcut.')
    if (await transactionStore.get(origin.id)) throw new TypeError('Borç başlangıç hareketi zaten mevcut.')
    const duplicateOrigin = (await debtStore.getAll()).some(item => item.originTransactionId === origin.id && item.deleted_at === null)
    if (duplicateOrigin) throw new TypeError('Bu başlangıç hareketi başka bir borca zaten bağlı.')
    await transactionStore.add(origin)
    await debtStore.add(debt)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('transactions', origin, undefined))
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('debts', debt, undefined))
    await tx.done
  }

  async saveWithRepayment(debt: FinancialDebt, repayment: DebtRepayment, transaction: FinancialTransaction): Promise<void> {
    validateDebt(debt)
    validateTransaction(transaction)
    if (!debt.repayments.some(item => item.transactionId === transaction.id && item.transactionId === repayment.transactionId)) {
      throw new TypeError('Geri ödeme, güncellenen borç kaydında bulunmalı.')
    }
    validateDebtRepaymentTransaction(debt, repayment, transaction)
    const database = await getDatabase()
    const tx = database.transaction(['debts', 'transactions', 'accounts', 'categories', 'syncOutbox'], 'readwrite')
    const debtStore = tx.objectStore('debts')
    const transactionStore = tx.objectStore('transactions')
    const previousDebt = await debtStore.get(debt.id)
    if (!previousDebt || previousDebt.deleted_at !== null) throw new TypeError('Güncellenecek borç kaydı bulunamadı.')
    const account = await tx.objectStore('accounts').get(transaction.accountId)
    if (!account || account.deleted_at !== null || account.type === 'credit' || account.openingBalance.currency !== transaction.amount.currency) {
      throw new TypeError('Borç geri ödeme hareketi kredi kartı olmayan ve aynı para biriminde bir hesaba bağlı olmalı.')
    }
    if (transaction.categoryId) {
      const category = await tx.objectStore('categories').get(transaction.categoryId)
      if (!category || category.deleted_at !== null || category.kind !== transaction.kind) throw new TypeError('Borç geri ödeme kategorisi işlem türüyle eşleşmiyor.')
    }
    const origin = await transactionStore.get(debt.originTransactionId)
    if (!origin) throw new TypeError('Borç başlangıç hareketi bulunamadı.')
    validateDebtOriginationTransaction(debt, origin)
    const [allDebts, allTransactions] = await Promise.all([debtStore.getAll(), transactionStore.getAll()])
    const transactionById = new Map(allTransactions.map(item => [item.id, item]))
    const candidateDebts = [...allDebts.filter(item => item.id !== debt.id && item.deleted_at === null), debt]
    const allocatedByTransaction = new Map<string, number>()
    for (const item of candidateDebts) {
      validateDebt(item)
      const linkedOrigin = transactionById.get(item.originTransactionId)
      if (!linkedOrigin) throw new TypeError('Borç başlangıç hareketi bulunamadı.')
      validateDebtOriginationTransaction(item, linkedOrigin)
      for (const itemRepayment of item.repayments) {
        const ledger = itemRepayment.transactionId === transaction.id ? transaction : transactionById.get(itemRepayment.transactionId)
        if (!ledger) throw new TypeError('Borç geri ödeme hareketi bulunamadı.')
        validateDebtRepaymentTransaction(item, itemRepayment, ledger)
        const allocated = (allocatedByTransaction.get(ledger.id) ?? 0) + itemRepayment.amount.minorUnits
        if (!Number.isSafeInteger(allocated) || allocated > ledger.amount.minorUnits) throw new RangeError('Borç ödemeleri defter hareketi tutarını aşamaz.')
        allocatedByTransaction.set(ledger.id, allocated)
      }
    }
    const previousTransaction = await transactionStore.get(transaction.id)
    if (previousTransaction && previousTransaction.deleted_at === null) throw new TypeError('Geri ödeme hareketi zaten kaydedilmiş.')
    await transactionStore.put(transaction)
    await debtStore.put(debt)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('transactions', transaction, previousTransaction))
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('debts', debt, previousDebt))
    await tx.done
  }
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
    throw new TypeError('Borç kayıtları bağlı nakit hareketlerini ve net varlık geçmişini korumak için silinemez; borcu geri ödemelerle kapat.');
    /* istanbul ignore next */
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
