import { describe, expect, it } from 'vitest'
import { suggestCardPayment } from './card-payment-suggestion'
import type { FinancialAccount } from './account'
const card:FinancialAccount={id:'card',created_at:'2026-01-01T00:00:00Z',updated_at:'2026-01-01T00:00:00Z',deleted_at:null,owner_id:null,name:'Kredi kartı',type:'credit',openingBalance:{minorUnits:50000,currency:'TRY'},institution:null}
const source:FinancialAccount={...card,id:'bank',name:'Vadesiz',type:'bank',openingBalance:{minorUnits:100000,currency:'TRY'}}
const statement={accountId:'card',currency:'TRY',closingDate:'2026-11-30',previousClosingDate:'2026-10-30',paymentDueDate:'2026-12-15',statementBalanceMinorUnits:45000,minimumPaymentMinorUnits:9000}
describe('card payment suggestions',()=>{
 it('suggests a full statement transfer from a matching active account',()=>expect(suggestCardPayment(statement,card,[card,source])).toMatchObject({sourceAccountId:'bank',amountMinorUnits:45000,dueOn:'2026-12-15',isFullStatement:true}))
 it('does not suggest payment for a zero statement',()=>expect(suggestCardPayment({...statement,statementBalanceMinorUnits:0},card,[card,source])).toBeNull())
})
