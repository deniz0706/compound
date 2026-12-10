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
  const result=previewStatementImport('Tarih;Açıklama;Tutar\n01.12.2026;Market;-250,00',profile,account,[],[category],[rule])
  expect(result.rows[0].suggestedCategoryId).toBe(category.id)
  expect(buildImportedTransactions(result,account,'rule-batch')[0].categoryId).toBe(category.id)
 })

 it('auto-categorizes known merchants and uses existing transaction history',()=>{
  const categories=createSystemCategories()
  const csv=[
   'Tarih;Açıklama;Tutar',
   '2026-12-01;MIGROS SANAL MARKET;-1.248,90',
   '2026-12-02;BIM MAGAZALARI;-386,50',
   '2026-12-03;SHELL ISTASYON;-1.750,00',
   '2026-12-04;NETFLIX.COM;-229,99',
   '2026-12-05;SPOTIFY PREMIUM;-99,99',
   '2026-12-06;GETIR YEMEK;-420,00',
   '2026-12-07;TRENDYOL;-689,90',
   '2026-12-08;ISTANBULKART;-300,00',
   '2026-12-09;TURKCELL FATURA;-540,00',
   '2026-12-10;ECZANE;-275,00',
   '2026-12-11;STARBUCKS;-185,00',
   '2026-12-12;LCW MAGAZA;-799,99',
   '2026-12-13;OPET AKARYAKIT;-1.400,00',
   '2026-12-14;YEMEKSEPETI;-315,00',
   '2026-12-15;A101 MARKET;-462,75',
   '2026-12-16;GOOGLE PLAY;-59,99',
   '2026-12-17;KIRTASIYE;-210,00',
   '2026-12-18;ISTANBUL OTOPARK;-120,00',
   '2026-12-19;MAAS ODEMESI;18.500,00',
   '2026-12-20;BANKA FAIZ GETIRISI;145,32'
  ].join('\\n')
  const profileYmd:BankProfile={...profile,dateFormat:'yyyy-MM-dd'}
  const result=previewStatementImport(csv,profileYmd,account,[],categories,[])
  expect(result.readyCount).toBe(20)
  expect(result.rows.filter(row=>row.suggestedCategoryId)).toHaveLength(18)
  const byTitle=Object.fromEntries(result.rows.map(row=>[row.title,row.suggestedCategoryId]))
  const categoryId=(name:string,kind:'income'|'expense')=>categories.find(item=>item.name===name&&item.kind===kind)!.id
  expect(byTitle['MIGROS SANAL MARKET']).toBe(categoryId('Market','expense'))
  expect(byTitle['SHELL ISTASYON']).toBe(categoryId('Ulaşım','expense'))
  expect(byTitle['NETFLIX.COM']).toBe(categoryId('Eğlence','expense'))
  expect(byTitle['TURKCELL FATURA']).toBe(categoryId('Faturalar','expense'))
  expect(byTitle['MAAS ODEMESI']).toBe(categoryId('Maaş','income'))
  expect(byTitle['BANKA FAIZ GETIRISI']).toBe(categoryId('Yatırım getirisi','income'))
  expect(byTitle['TRENDYOL']).toBeUndefined()
  expect(byTitle['LCW MAGAZA']).toBeUndefined()
 })
 it('uses repeated categorized history when no explicit merchant rule exists',()=>{
  const category=createSystemCategories().find(item=>item.name==='Market'&&item.kind==='expense')!
  const history:FinancialTransaction[]=['ALFA BAKKAL POS 12345','ALFA BAKKAL POS 67890'].map((title,index)=>({id:'history-'+index,created_at:'2026-12-01T00:00:00Z',updated_at:'2026-12-01T00:00:00Z',deleted_at:null,owner_id:null,kind:'expense',amount:{minorUnits:5000,currency:'TRY'},title,categoryId:category.id,accountId:'a1',destinationAccountId:null,occurredAt:'2026-12-01T12:00:00Z',note:null}))
  const result=previewStatementImport('Tarih;Açıklama;Tutar\\n01.12.2026;ALFA BAKKAL POS 99887;-50,00',profile,account,[],[category],[],history)
  expect(result.rows[0].suggestedCategoryId).toBe(category.id)
  expect(result.rows[0].suggestionReason).toContain('benzer işlemde')
 })

})
