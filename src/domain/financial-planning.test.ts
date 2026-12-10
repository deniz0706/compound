import {describe,it,expect} from 'vitest'
import {buildCashflowForecast,calculateDailySpendable,recommendBudgetsFromHistory,calculateBudgetTrend} from './financial-planning'
import type {FinancialAccount} from './account'
import type {FinancialTransaction} from './transaction'
import type {RecurringTransaction} from './recurring-transaction'
import type {FinancialObligation} from './obligation'
const meta=(id:string,date='2026-12-01T00:00:00.000Z')=>({id,created_at:date,updated_at:date,deleted_at:null,owner_id:null})
const account=(id:string,type:FinancialAccount['type'],balance:number,extra:Partial<FinancialAccount>={}):FinancialAccount=>({...meta(id),name:id,type,openingBalance:{minorUnits:balance,currency:'TRY'},institution:null,...extra})
const transaction=(id:string,kind:FinancialTransaction['kind'],amount:number,accountId:string,date:string,categoryId:string|null=null):FinancialTransaction=>({...meta(id,date),kind,amount:{minorUnits:amount,currency:'TRY'},title:id,categoryId,accountId,destinationAccountId:null,occurredAt:date,note:null})
const recurring=(id:string,kind:RecurringTransaction['kind'],amount:number,accountId:string,due='2026-12-12'):RecurringTransaction=>({...meta(id),title:id,kind,amount:{minorUnits:amount,currency:'TRY'},accountId,destinationAccountId:null,categoryId:null,autoPost:false,frequency:'monthly',interval:1,nextDueOn:due,anchorDay:12,anchorMonth:12,endDate:null,status:'active',note:null})
const obligation=(id:string,amount:number,due='2026-12-15'):FinancialObligation=>({...meta(id),title:id,amount:{minorUnits:amount,currency:'TRY'},dueOn:due,accountId:null,status:'pending',note:null})
describe('buildCashflowForecast',()=>{
 it('combines balances, recurring movements and pending obligations by currency',()=>{
  const result=buildCashflowForecast({accounts:[account('bank','bank',100000)],transactions:[],recurring:[recurring('salary','income',50000,'bank'),recurring('rent','expense',30000,'bank')],obligations:[obligation('bill',10000)],referenceDate:new Date('2026-12-10T12:00:00+03:00'),days:10})[0]
  expect(result.startingBalanceMinorUnits).toBe(100000)
  expect(result.days.find(day=>day.date==='2026-12-12')?.closingBalanceMinorUnits).toBe(120000)
  expect(result.days.find(day=>day.date==='2026-12-15')?.closingBalanceMinorUnits).toBe(110000)
 })
 it('does not count a recurring expense twice when the same payment is a pending obligation',()=>{
  const recurringRent=recurring('Kira','expense',30000,'bank','2026-12-12')
  const rentObligation={...obligation('Kira',30000,'2026-12-12'),title:'Kira',accountId:'bank'}
  const result=buildCashflowForecast({accounts:[account('bank','bank',100000)],transactions:[],recurring:[recurringRent],obligations:[rentObligation],referenceDate:new Date('2026-12-10T12:00:00+03:00'),days:5})[0]
  expect(result.events.filter(item=>item.date==='2026-12-12'&&item.direction==='out')).toHaveLength(1)
  expect(result.days.find(day=>day.date==='2026-12-12')?.closingBalanceMinorUnits).toBe(70000)
 })
 it('uses the one-off expected income date as the daily-spendable planning horizon',()=>{
  const oneOff={...recurring('commission','income',450000,'bank','2026-12-18'),frequency:'once' as const}
  const forecast=buildCashflowForecast({accounts:[account('bank','bank',100000)],transactions:[],recurring:[oneOff],obligations:[],referenceDate:new Date('2026-12-10T12:00:00+03:00'),days:30})[0]
  const nextIncome=forecast.events.find(event=>event.kind==='income'&&event.currency==='TRY')
  expect(nextIncome?.date).toBe('2026-12-18')
  expect(calculateDailySpendable(100000,new Date('2026-12-10T12:00:00+03:00'),nextIncome?.date??null)).toMatchObject({daysRemaining:9,periodEnd:'2026-12-18',minorUnits:11111})
 })
 it('adds card statement due date as a projected cash outflow',()=>{
  const card=account('card','credit',25000,{statementClosingDay:10,paymentDueDay:20})
  const result=buildCashflowForecast({accounts:[account('bank','bank',100000),card],transactions:[],recurring:[],obligations:[],referenceDate:new Date('2026-12-12T12:00:00+03:00'),days:45})[0]
  expect(result.events.some(item=>item.source==='card-statement'&&item.date==='2026-12-20')).toBe(false)
  expect(result.events.some(item=>item.source==='card-statement'&&item.date==='2027-01-20')).toBe(true)
 })
 it('does not add a second card-statement event when a matching obligation is linked to the card',()=>{
  const card=account('card','credit',25000,{statementClosingDay:10,paymentDueDay:20})
  const cardObligation={...obligation('Kart borcu',25000,'2026-12-20'),accountId:'card'}
  const result=buildCashflowForecast({accounts:[account('bank','bank',100000),card],transactions:[],recurring:[],obligations:[cardObligation],referenceDate:new Date('2026-12-12T12:00:00+03:00'),days:15})[0]
  expect(result.events.filter(item=>item.source==='card-statement')).toHaveLength(0)
 })
 it('includes one-time expected income in cashflow without treating it as recorded money',()=>{
  const oneOff={...recurring('freelance','income',450000,'bank','2026-12-18'),frequency:'once' as const}
  const result=buildCashflowForecast({accounts:[account('bank','bank',100000)],transactions:[],recurring:[oneOff],obligations:[],referenceDate:new Date('2026-12-10T12:00:00+03:00'),days:15})[0]
  expect(result.startingBalanceMinorUnits).toBe(100000)
  expect(result.events).toContainEqual(expect.objectContaining({date:'2026-12-18',title:'freelance',amountMinorUnits:450000,direction:'in',source:'one-time',kind:'income'}))
  expect(result.days.find(day=>day.date==='2026-12-18')?.closingBalanceMinorUnits).toBe(550000)
 })
 it('replaces a posted one-time income forecast with the actual ledger amount exactly once',()=>{
  const oneOff={...recurring('commission','income',450000,'bank','2026-12-18'),frequency:'once' as const,status:'completed' as const}
  const posted={...transaction('commission-received','income',425000,'bank','2026-12-18T09:00:00+03:00'),recurringTemplateId:oneOff.id,recurringOccurrenceDate:oneOff.nextDueOn}
  const result=buildCashflowForecast({accounts:[account('bank','bank',100000)],transactions:[posted],recurring:[oneOff],obligations:[],referenceDate:new Date('2026-12-10T12:00:00+03:00'),days:15})[0]
  expect(result.startingBalanceMinorUnits).toBe(525000)
  expect(result.events.filter(event=>event.kind==='income'&&event.date==='2026-12-18')).toHaveLength(0)
  expect(result.days.find(day=>day.date==='2026-12-18')?.closingBalanceMinorUnits).toBe(525000)
 })
 it('uses the actual date of a posted one-time income, not its planned due date',()=>{
  const oneOff={...recurring('commission','income',450000,'bank','2026-12-15'),frequency:'once' as const,status:'completed' as const}
  const posted={...transaction('commission-received','income',425000,'bank','2026-12-18T09:00:00+03:00'),recurringTemplateId:oneOff.id,recurringOccurrenceDate:oneOff.nextDueOn}
  const result=buildCashflowForecast({accounts:[account('bank','bank',100000)],transactions:[posted],recurring:[oneOff],obligations:[],referenceDate:new Date('2026-12-19T12:00:00+03:00'),days:15})[0]
  expect(result.startingBalanceMinorUnits).toBe(525000)
  expect(result.events.filter(event=>event.kind==='income'&&event.date==='2026-12-15')).toHaveLength(0)
  expect(result.events.filter(event=>event.kind==='income'&&event.date==='2026-12-18')).toHaveLength(0)
 })
 it('keeps the next recurring forecast while the already posted occurrence is included in the ledger once',()=>{
  const monthly=recurring('salary','income',50000,'bank','2027-01-12')
  const posted={...transaction('salary-dec','income',48000,'bank','2026-12-12T09:00:00+03:00'),recurringTemplateId:monthly.id,recurringOccurrenceDate:'2026-12-12'}
  const result=buildCashflowForecast({accounts:[account('bank','bank',100000)],transactions:[posted],recurring:[monthly],obligations:[],referenceDate:new Date('2026-12-10T12:00:00+03:00'),days:40})[0]
  expect(result.startingBalanceMinorUnits).toBe(148000)
  expect(result.events.filter(event=>event.kind==='income').map(event=>[event.date,event.amountMinorUnits])).toContainEqual(['2027-01-12',50000])
  expect(result.days.find(day=>day.date==='2026-12-12')?.closingBalanceMinorUnits).toBe(148000)
 })
 it('moves future recurring credit-card charges to the estimated statement payment date',()=>{
  const card=account('card','credit',0,{statementClosingDay:10,paymentDueDay:20})
  const template=recurring('streaming','expense',12000,'card','2027-01-05')
  const result=buildCashflowForecast({accounts:[account('bank','bank',100000),card],transactions:[],recurring:[template],obligations:[],referenceDate:new Date('2026-12-12T12:00:00+03:00'),days:45})[0]
  expect(result.events.some(item=>item.source==='card-statement'&&item.title==='card · streaming'&&item.date==='2027-01-20'&&item.amountMinorUnits===12000)).toBe(true)
 })
 it('does not silently convert currencies or include credit-card account balances as cash',()=>{
  const result=buildCashflowForecast({accounts:[account('bank','bank',10000),{...account('usd','bank',5000),openingBalance:{minorUnits:5000,currency:'USD'}},account('card','credit',9000)],transactions:[],recurring:[],obligations:[],referenceDate:new Date('2026-12-10T12:00:00+03:00'),days:1})
  expect(result.map(item=>[item.currency,item.startingBalanceMinorUnits])).toEqual([['TRY',10000],['USD',5000]])
 })
 it('rejects invalid forecast horizon',()=>expect(()=>buildCashflowForecast({accounts:[],transactions:[],recurring:[],obligations:[],days:0})).toThrow(RangeError))
})
describe('calculateDailySpendable',()=>{
 it('divides free balance by remaining days to month end',()=>{
  expect(calculateDailySpendable(31000,new Date('2026-12-10T12:00:00+03:00'))).toMatchObject({minorUnits:1409,daysRemaining:22,periodEnd:'2026-12-31'})
 })
 it('uses an earlier next-income date when supplied',()=>{
  expect(calculateDailySpendable(10000,new Date('2026-12-10T12:00:00+03:00'),'2026-12-14')).toMatchObject({minorUnits:2000,daysRemaining:5})
 })
 it('never recommends spending from a negative balance',()=>expect(calculateDailySpendable(-1000,new Date('2026-12-10T12:00:00+03:00')).minorUnits).toBe(0))
})
describe('budget recommendations',()=>{
 it('averages the three completed months and adds a modest buffer',()=>{
  const rows=[transaction('a','expense',10000,'x','2026-09-10T12:00:00+03:00','food'),transaction('b','expense',20000,'x','2026-10-10T12:00:00+03:00','food'),transaction('c','expense',30000,'x','2026-11-10T12:00:00+03:00','food'),transaction('current','expense',90000,'x','2026-12-10T12:00:00+03:00','food')]
  expect(recommendBudgetsFromHistory(rows,new Date('2026-12-10T12:00:00+03:00'))[0]).toMatchObject({categoryId:'food',averageMonthlyMinorUnits:20000,recommendedMinorUnits:22000,monthsObserved:3})
 })
 it('omits categories with fewer than two active history months',()=>{
  expect(recommendBudgetsFromHistory([transaction('a','expense',100,'x','2026-11-10T12:00:00+03:00','food')],new Date('2026-12-10T12:00:00+03:00'))).toEqual([])
 })
 it('detects trend and over-limit months',()=>{
  expect(calculateBudgetTrend([100,150,250],200)).toEqual({averageMinorUnits:167,overLimitMonths:1,trend:'rising'})
 })
})
