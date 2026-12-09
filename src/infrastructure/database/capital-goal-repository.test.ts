import 'fake-indexeddb/auto'
import { afterAll, describe, expect, it } from 'vitest'
import { newRecordMetadata } from '../../domain/record'
import type { FinancialAccount } from '../../domain/account'
import { closeDatabaseForTests } from './db'
import { IndexedDbCapitalGoalRepository } from './capital-goal-repository'

const account: FinancialAccount = { ...newRecordMetadata(),name:'Birikim',type:'savings',openingBalance:{minorUnits:0,currency:'TRY'},institution:null }
const goal = { ...newRecordMetadata(),name:'Acil durum fonu',kind:'emergency' as const,target:{minorUnits:100000,currency:'TRY'},accountId:account.id,targetDate:null }
afterAll(async()=>closeDatabaseForTests())
describe('IndexedDbCapitalGoalRepository',()=>{
 it('persists a goal linked to an account',async()=>{const repo=new IndexedDbCapitalGoalRepository();await repo.save(goal,[account]);expect(await repo.findActive()).toContainEqual(goal)})
 it('prevents one account from being counted in multiple goals',async()=>{const repo=new IndexedDbCapitalGoalRepository();await expect(repo.save({...goal,id:'another-goal'},[account])).rejects.toThrow()})
})
