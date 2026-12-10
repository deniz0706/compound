import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { closeDatabaseForTests, getDatabase } from './db'
import { IndexedDbTransactionRepository } from './transaction-repository'
import type { FinancialAccount } from '../../domain/account'
import type { FinancialTransaction } from '../../domain/transaction'

const account:FinancialAccount={id:'import-account',created_at:'2026-12-01T00:00:00Z',updated_at:'2026-12-01T00:00:00Z',deleted_at:null,owner_id:null,name:'Banka',type:'bank',openingBalance:{minorUnits:0,currency:'TRY'},institution:null}
const row=(id:string,hash:string,batch='batch-1'):FinancialTransaction=>({id,created_at:'2026-12-01T00:00:00Z',updated_at:'2026-12-01T00:00:00Z',deleted_at:null,owner_id:null,kind:'expense',amount:{minorUnits:12500,currency:'TRY'},title:'Market',categoryId:null,accountId:account.id,destinationAccountId:null,occurredAt:'2026-12-01T12:00:00.000Z',note:'Ekstre',importBatchId:batch,importHash:hash})
afterAll(async()=>closeDatabaseForTests())
describe('statement import repository',()=>{
 beforeEach(async()=>{await closeDatabaseForTests();const db=await getDatabase();const tx=db.transaction(['accounts','transactions','syncOutbox'],'readwrite');await tx.objectStore('accounts').clear();await tx.objectStore('transactions').clear();await tx.objectStore('syncOutbox').clear();await tx.done;await db.put('accounts',account)})
 it('imports atomically and can undo the exact batch',async()=>{
  const repo=new IndexedDbTransactionRepository()
  await repo.importBatch([row('imp-1','hash-1'),row('imp-2','hash-2')])
  expect((await repo.findActive()).filter(item=>item.importBatchId==='batch-1')).toHaveLength(2)
  expect(await repo.undoImportBatch('batch-1',new Date('2026-12-10T00:00:00Z'))).toBe(2)
  expect((await repo.findActive()).filter(item=>item.importBatchId==='batch-1')).toHaveLength(0)
  const db=await getDatabase()
  expect((await db.get('transactions','imp-1'))?.deleted_at).toBe('2026-12-10T00:00:00.000Z')
 })
 it('rejects repeated hashes without partially saving the batch',async()=>{
  const repo=new IndexedDbTransactionRepository()
  await expect(repo.importBatch([row('imp-1','same'),row('imp-2','same')])).rejects.toThrow(/yinelenen/)
  expect((await repo.findActive()).filter(item=>item.importBatchId==='batch-1')).toHaveLength(0)
 })
 it('rejects hashes already imported by an earlier batch',async()=>{
  const repo=new IndexedDbTransactionRepository()
  await repo.importBatch([row('imp-1','hash-1')])
  await expect(repo.importBatch([row('imp-2','hash-1','batch-2')])).rejects.toThrow(/daha önce/)
  expect((await repo.findActive()).filter(item=>item.importBatchId==='batch-2')).toHaveLength(0)
 })
})
