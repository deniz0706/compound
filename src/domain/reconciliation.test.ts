import { describe, expect, it } from 'vitest'
import { calculateReconciliation } from './reconciliation'
import type { FinancialAccount } from './account'
const account:FinancialAccount={id:'a',created_at:'2026-01-01T00:00:00Z',updated_at:'2026-01-01T00:00:00Z',deleted_at:null,owner_id:null,name:'Nakit',type:'cash',openingBalance:{minorUnits:10000,currency:'TRY'},institution:null}
describe('account reconciliation',()=>{
 it('calculates exact difference in minor units',()=>expect(calculateReconciliation(account,[],8500)).toMatchObject({recordedMinorUnits:10000,differenceMinorUnits:-1500,needsAdjustment:true}))
 it('rejects non-integer balance',()=>expect(()=>calculateReconciliation(account,[],1.5)).toThrow())
})
