import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { closeDatabaseForTests, getDatabase } from './db'
import { IndexedDbAccountRepository } from './account-repository'
import type { FinancialAccount } from '../../domain/account'
const account:FinancialAccount={id:'archive-account',created_at:'2026-12-01T00:00:00Z',updated_at:'2026-12-01T00:00:00Z',deleted_at:null,owner_id:null,name:'Eski banka',type:'bank',openingBalance:{minorUnits:10000,currency:'TRY'},institution:null}
afterAll(async()=>closeDatabaseForTests())
describe('account archive',()=>{
 beforeEach(async()=>{await closeDatabaseForTests();const db=await getDatabase();const tx=db.transaction(['accounts','transactions','recurringTransactions','syncOutbox'],'readwrite');await tx.objectStore('accounts').clear();await tx.objectStore('transactions').clear();await tx.objectStore('recurringTransactions').clear();await tx.objectStore('syncOutbox').clear();await tx.done})
 it('archives and restores an account without deleting its identity',async()=>{
  const repo=new IndexedDbAccountRepository();await repo.save(account)
  await repo.archive(account.id,new Date('2026-12-10T00:00:00Z'))
  expect(await repo.findActive()).toHaveLength(0)
  expect(await repo.findAll()).toMatchObject([{id:account.id,archivedAt:'2026-12-10T00:00:00.000Z',deleted_at:null}])
  await repo.unarchive(account.id)
  expect(await repo.findActive()).toHaveLength(1)
 })
})
