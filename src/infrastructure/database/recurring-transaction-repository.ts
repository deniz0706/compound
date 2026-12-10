import type { RecurringTransaction } from '../../domain/recurring-transaction'
import { advanceRecurringTemplate, validateRecurringTransaction } from '../../domain/recurring-transaction'
import type { FinancialTransaction } from '../../domain/transaction'
import { validateTransaction } from '../../domain/transaction'
import { markDeleted } from '../../domain/record'
import { getDatabase } from './db'
export class IndexedDbRecurringTransactionRepository {
  async save(item: RecurringTransaction): Promise<void> {
    validateRecurringTransaction(item); const db = await getDatabase(), account = await db.get('accounts', item.accountId)
    if (!account || account.deleted_at !== null || account.type === 'credit') throw new TypeError('A valid non-credit account is required.')
    if (account.openingBalance.currency !== item.amount.currency) throw new TypeError('Recurring currency must match account currency.')
    await db.put('recurringTransactions', item)
  }
  async findActive(): Promise<RecurringTransaction[]> { const db=await getDatabase(); return (await db.getAll('recurringTransactions')).filter(x=>x.deleted_at===null).sort((a,b)=>a.nextDueOn.localeCompare(b.nextDueOn)) }
  async recordNextDue(id: string, transaction: FinancialTransaction): Promise<void> {
    validateTransaction(transaction); const db=await getDatabase(), tx=db.transaction(['recurringTransactions','transactions'],'readwrite')
    const templates=tx.objectStore('recurringTransactions'), transactions=tx.objectStore('transactions'), item=await templates.get(id)
    if (!item || item.deleted_at!==null || item.status!=='active') throw new TypeError('Recurring template is not active.')
    if (transaction.recurringTemplateId!==id || transaction.recurringOccurrenceDate!==item.nextDueOn) throw new TypeError('Occurrence does not match the next due date.')
    if (transaction.kind!==item.kind || transaction.accountId!==item.accountId || transaction.amount.minorUnits!==item.amount.minorUnits || transaction.amount.currency!==item.amount.currency) throw new TypeError('Generated transaction does not match its template.')
    if ((await transactions.getAll()).some(x=>x.recurringTemplateId===id && x.recurringOccurrenceDate===item.nextDueOn && x.deleted_at===null)) throw new TypeError('This occurrence was already recorded.')
    await transactions.add(transaction); await templates.put(advanceRecurringTemplate(item)); await tx.done
  }
  async skipNextDue(id: string): Promise<void> { const db=await getDatabase(), tx=db.transaction('recurringTransactions','readwrite'), store=tx.objectStore('recurringTransactions'), item=await store.get(id); if(!item||item.deleted_at!==null||item.status!=='active')throw new TypeError('Recurring template is not active.'); await store.put(advanceRecurringTemplate(item)); await tx.done }
  async softDelete(id:string,now=new Date()):Promise<void>{const db=await getDatabase(),item=await db.get('recurringTransactions',id);if(!item||item.deleted_at!==null)return;await db.put('recurringTransactions',markDeleted(item,now))}
}