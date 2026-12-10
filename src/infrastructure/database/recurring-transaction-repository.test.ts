import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { closeDatabaseForTests, getDatabase } from './db'
import { IndexedDbRecurringTransactionRepository } from './recurring-transaction-repository'
import type { RecurringTransaction } from '../../domain/recurring-transaction'
import type { FinancialAccount } from '../../domain/account'
import type { FinancialTransaction } from '../../domain/transaction'
import { createSystemCategories } from '../../domain/category'
const expenseCategoryId = createSystemCategories().find(item => item.name === 'Konut' && item.kind === 'expense')!.id
const account:FinancialAccount={id:'rec-account',created_at:'2026-12-01T00:00:00.000Z',updated_at:'2026-12-01T00:00:00.000Z',deleted_at:null,owner_id:null,name:'Banka',type:'bank',openingBalance:{minorUnits:0,currency:'TRY'},institution:null}
const template:RecurringTransaction={id:'rec-1',created_at:'2026-12-01T00:00:00.000Z',updated_at:'2026-12-01T00:00:00.000Z',deleted_at:null,owner_id:null,title:'Kira',kind:'expense',amount:{minorUnits:100000,currency:'TRY'},accountId:account.id,categoryId:expenseCategoryId,frequency:'monthly',interval:1,nextDueOn:'2026-12-15',anchorDay:15,anchorMonth:12,endDate:null,status:'active',note:null}
const occurrence:FinancialTransaction={id:'rec-tx-1',created_at:'2026-12-15T09:00:00.000Z',updated_at:'2026-12-15T09:00:00.000Z',deleted_at:null,owner_id:null,kind:'expense',amount:{minorUnits:100000,currency:'TRY'},title:'Kira',categoryId:expenseCategoryId,accountId:account.id,destinationAccountId:null,occurredAt:'2026-12-15T09:00:00.000Z',note:null,recurringTemplateId:template.id,recurringOccurrenceDate:'2026-12-15'}
afterAll(async()=>closeDatabaseForTests())
beforeEach(async()=>{await closeDatabaseForTests();const db=await getDatabase();const tx=db.transaction(['accounts','categories','recurringTransactions','transactions','syncOutbox'],'readwrite');for(const name of ['accounts','categories','recurringTransactions','transactions','syncOutbox'] as const)await tx.objectStore(name).clear();await tx.done;await db.put('accounts',account);for(const item of createSystemCategories())await db.put('categories',item)})
describe('recurring repository',()=>{
 it('creates a transaction and advances template atomically',async()=>{const db=await getDatabase();const repo=new IndexedDbRecurringTransactionRepository();await repo.save(template);await repo.recordNextDue(template.id,occurrence);expect((await db.get('transactions',occurrence.id))?.recurringOccurrenceDate).toBe('2026-12-15');expect((await db.get('recurringTransactions',template.id))?.nextDueOn).toBe('2027-01-15');expect(await db.getAll('syncOutbox')).toHaveLength(3)})
 it('stores the actual posting date while preserving the scheduled occurrence identity', async () => {
  const db = await getDatabase()
  const repo = new IndexedDbRecurringTransactionRepository()
  const monthly = { ...template, nextDueOn: '2026-12-15' }
  const posted = { ...occurrence, id: 'late-rent-payment', occurredAt: '2026-12-18T09:00:00.000Z', recurringTemplateId: monthly.id, recurringOccurrenceDate: monthly.nextDueOn }
  await repo.save(monthly)
  await repo.recordNextDue(monthly.id, posted)
  expect((await db.get('transactions', posted.id))?.occurredAt).toBe('2026-12-18T09:00:00.000Z')
  expect((await db.get('transactions', posted.id))?.recurringOccurrenceDate).toBe('2026-12-15')
  expect((await db.get('recurringTransactions', monthly.id))?.nextDueOn).toBe('2027-01-15')
  await expect(repo.recordNextDue(monthly.id, { ...posted, id: 'late-rent-payment-duplicate' })).rejects.toThrow()
  expect((await db.getAll('transactions')).filter(item => item.recurringTemplateId === monthly.id)).toHaveLength(1)
 })
 it('allows recurring card expenses but keeps card accounts out of recurring income and transfers', async () => {
  const db = await getDatabase()
  const repo = new IndexedDbRecurringTransactionRepository()
  const card = { ...account, id: 'rec-card', type: 'credit' as const }
  await db.put('accounts', card)
  await expect(repo.save({ ...template, id: 'card-expense', accountId: card.id })).resolves.toBeUndefined()
  await expect(repo.save({ ...template, id: 'card-income', kind: 'income', accountId: card.id })).rejects.toThrow()
 })
 it('records recurring transfers with both account references', async () => {
  const db = await getDatabase()
  const repo = new IndexedDbRecurringTransactionRepository()
  const destination = { ...account, id: 'rec-destination', name: 'Birikim' }
  await db.put('accounts', destination)
  const transferTemplate: RecurringTransaction = { ...template, id: 'rec-transfer', title: 'Aylık birikim', kind: 'transfer', categoryId: null, destinationAccountId: destination.id }
  const transferOccurrence: FinancialTransaction = { ...occurrence, id: 'rec-transfer-tx', kind: 'transfer', title: transferTemplate.title, categoryId: null, destinationAccountId: destination.id, recurringTemplateId: transferTemplate.id }
  await repo.save(transferTemplate)
  await repo.recordNextDue(transferTemplate.id, transferOccurrence)
  expect((await db.get('transactions', transferOccurrence.id))?.destinationAccountId).toBe(destination.id)
 })
 it('rejects category labels instead of stable category IDs',async()=>{const repo=new IndexedDbRecurringTransactionRepository(),db=await getDatabase();await expect(repo.save({...template,id:'legacy-category-template',categoryId:'Konut'})).rejects.toThrow('category');expect(await db.get('recurringTransactions','legacy-category-template')).toBeUndefined()})
 it('prevents duplicate generation',async()=>{const repo=new IndexedDbRecurringTransactionRepository(),db=await getDatabase();await repo.save(template);await repo.recordNextDue(template.id,occurrence);await expect(repo.recordNextDue(template.id,{...occurrence,id:'duplicate'})).rejects.toThrow();expect((await db.getAll('transactions')).filter(x=>x.recurringTemplateId===template.id)).toHaveLength(1)})
 it('skips a due date without a transaction',async()=>{const repo=new IndexedDbRecurringTransactionRepository();await repo.save(template);await repo.skipNextDue(template.id);const db=await getDatabase();expect((await db.get('recurringTransactions',template.id))?.nextDueOn).toBe('2027-01-15')})
})
describe('one-time income repository flow', () => {
 it('records the actual received amount when it differs from the estimate, without changing the next planned amount', async () => {
  const db = await getDatabase()
  const repo = new IndexedDbRecurringTransactionRepository()
  const oneTime: RecurringTransaction = { ...template, id: 'variable-income', title: 'Prim', kind: 'income', categoryId: null, frequency: 'once', nextDueOn: '2026-12-20', autoPost: false }
  const actual: FinancialTransaction = { ...occurrence, id: 'variable-income-tx', title: oneTime.title, kind: 'income', categoryId: null, amount: { minorUnits: 72500, currency: 'TRY' }, occurredAt: '2026-12-20T09:00:00.000Z', recurringTemplateId: oneTime.id, recurringOccurrenceDate: oneTime.nextDueOn }
  await repo.save(oneTime)
  await repo.recordNextDue(oneTime.id, actual)
  expect((await db.get('transactions', actual.id))?.amount.minorUnits).toBe(72500)
  expect((await db.get('recurringTransactions', oneTime.id))?.status).toBe('completed')
 })

 it('records a planned irregular income once and completes its template atomically', async () => {
  const db = await getDatabase()
  const repo = new IndexedDbRecurringTransactionRepository()
  const oneTime: RecurringTransaction = { ...template, id: 'one-time-income', title: 'Serbest iş ödemesi', kind: 'income', categoryId: null, frequency: 'once', nextDueOn: '2026-12-20', autoPost: false }
  const income: FinancialTransaction = { ...occurrence, id: 'one-time-income-tx', title: oneTime.title, kind: 'income', categoryId: null, occurredAt: '2026-12-20T09:00:00.000Z', recurringTemplateId: oneTime.id, recurringOccurrenceDate: oneTime.nextDueOn }
  await repo.save(oneTime)
  await repo.recordNextDue(oneTime.id, income)
  expect((await db.get('recurringTransactions', oneTime.id))?.status).toBe('completed')
  expect((await db.get('transactions', income.id))?.kind).toBe('income')
  await expect(repo.recordNextDue(oneTime.id, { ...income, id: 'one-time-income-duplicate' })).rejects.toThrow('not active')
 })
})
