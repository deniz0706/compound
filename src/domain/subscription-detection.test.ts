import { describe, expect, it } from 'vitest'
import { detectSubscriptionCandidates } from './subscription-detection'
import type { FinancialTransaction } from './transaction'
const tx=(id:string,date:string,amount:number,title='STREAMFLIX')=>({id,created_at:date+'T00:00:00Z',updated_at:date+'T00:00:00Z',deleted_at:null,owner_id:null,kind:'expense' as const,amount:{minorUnits:amount,currency:'TRY'},title,categoryId:null,accountId:'a',destinationAccountId:null,occurredAt:date+'T12:00:00Z',note:null} satisfies FinancialTransaction)
describe('subscription detection',()=>{
 it('suggests stable monthly charges only after three observations',()=>{
  const result=detectSubscriptionCandidates([tx('1','2026-09-01',9990),tx('2','2026-10-01',10400),tx('3','2026-11-01',10000)])
  expect(result).toHaveLength(1);expect(result[0].transactionIds).toHaveLength(3)
 })
 it('does not suggest irregular or materially varying charges',()=>{
  expect(detectSubscriptionCandidates([tx('1','2026-09-01',10000),tx('2','2026-10-01',10000),tx('3','2026-11-01',15000)])).toHaveLength(0)
 })
})
