import { describe, expect, it } from 'vitest'
import { buildImportedTransactions, importRowHash, parseBankAmount, parseBankDate, parseDelimitedText, previewStatementImport, type BankProfile } from './statement-import'
import type { FinancialAccount } from './account'
import type { FinancialTransaction } from './transaction'
import { createSystemCategories } from './category'
import type { CategoryRule } from './categorization'

const account: FinancialAccount = { id:'a1',created_at:'2026-01-01T00:00:00Z',updated_at:'2026-01-01T00:00:00Z',deleted_at:null,owner_id:null,name:'Banka',type:'bank',openingBalance:{minorUnits:0,currency:'TRY'},institution:null }
const profile: BankProfile = { id:'test',name:'Test Bankası',delimiter:';',columns:{date:0,title:1,amount:2},dateFormat:'dd.MM.yyyy',amountConvention:'signed' }
describe('statement import',()=>{
 it('parses semicolon CSV with quoted separators',()=>expect(parseDelimitedText('Tarih;Açıklama;Tutar\n01.12.2026;"Market; şube";1.234,56',';')[1]).toEqual(['01.12.2026','Market; şube','1.234,56']))
 it('parses Turkish amounts and dates exactly',()=>{expect(parseBankAmount('1.234,56')).toBe(123456);expect(parseBankAmount('1.234')).toBe(123400);expect(parseBankAmount('-250,00')).toBe(-25000);expect(parseBankDate('31.12.2026','dd.MM.yyyy')).toBe('2026-12-31')})
 it('rejects invalid dates and malformed money',()=>{expect(()=>parseBankDate('31.02.2026','dd.MM.yyyy')).toThrow();expect(()=>parseBankAmount('1,2,3')).toThrow()})
 it('marks existing and within-file duplicates and creates import batch rows',()=>{
  const csv='Tarih;Açıklama;Tutar\n01.12.2026;Market;1.234,56\n01.12.2026;Market;1.234,56\n02.12.2026;Kira;-500,00'
  const existing: FinancialTransaction[]=[]
  const preview=previewStatementImport(csv,profile,account,existing)
  expect(preview.readyCount).toBe(2);expect(preview.duplicateCount).toBe(1)
  const built=buildImportedTransactions(preview,account,'batch-1',new Date('2026-12-10T00:00:00Z'))
  expect(built).toHaveLength(2);expect(built[0].importBatchId).toBe('batch-1');expect(built[0].amount.minorUnits).toBe(123456)
  expect(importRowHash('2026-12-01',123456,'Market',account.id)).toBe(built[0].importHash)
 })
 it('detects duplicates against existing normalized titles',()=>{
  const old: FinancialTransaction={id:'old',created_at:'2026-12-01T00:00:00Z',updated_at:'2026-12-01T00:00:00Z',deleted_at:null,owner_id:null,kind:'expense',amount:{minorUnits:123456,currency:'TRY'},title:'MARKET',categoryId:null,accountId:'a1',destinationAccountId:null,occurredAt:'2026-12-01T12:00:00Z',note:null}
  const result=previewStatementImport('Tarih;Açıklama;Tutar\n01.12.2026;Market;-1.234,56',profile,account,[old])
  expect(result.duplicateCount).toBe(1)
 })
 it('shows deterministic category rules in the preview and imported transaction',()=>{
  const category=createSystemCategories().find(item=>item.kind==='expense'&&item.name==='Market')!
  const rule:CategoryRule={id:'rule-market',pattern:'market',matchType:'contains',kind:'expense',categoryId:category.id,priority:10,enabled:true,hitCount:0}
  const result=previewStatementImport('Tarih;Açıklama;Tutar\\n01.12.2026;Market;-250,00',profile,account,[],[category],[rule])
  expect(result.rows[0].suggestedCategoryId).toBe(category.id)
  expect(buildImportedTransactions(result,account,'rule-batch')[0].categoryId).toBe(category.id)
 })

})
