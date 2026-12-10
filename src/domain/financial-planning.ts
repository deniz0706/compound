import type { FinancialAccount } from './account'
import { calculateAccountBalance } from './account'
import type { FinancialTransaction, TransactionKind } from './transaction'
import type { RecurringTransaction, RecurringForecastOccurrence } from './recurring-transaction'
import { forecastRecurringOccurrences } from './recurring-transaction'
import type { FinancialObligation } from './obligation'
import { buildLatestCardStatement } from './card-statement'
import type { Money } from './money'
import { localDateString, localMonthKey } from './date'
import { normalizeTitle } from './categorization'

export interface CashflowEvent {
  date: string
  title: string
  currency: Money['currency']
  amountMinorUnits: number
  direction: 'in' | 'out'
  source: 'recurring' | 'one-time' | 'obligation' | 'card-statement'
  kind: TransactionKind
  accountId: string | null
}
export interface CashflowDay {
  date: string
  currency: Money['currency']
  openingBalanceMinorUnits: number
  movementMinorUnits: number
  closingBalanceMinorUnits: number
}
export interface CashflowForecast {
  currency: Money['currency']
  startingBalanceMinorUnits: number
  events: CashflowEvent[]
  days: CashflowDay[]
  lowestBalanceMinorUnits: number
  lowestBalanceDate: string
}
function safeAdd(left:number,right:number,label:string):number {
  const value=left+right
  if(!Number.isSafeInteger(value)) throw new RangeError(label+' exceeds the safe integer range.')
  return value
}
function shiftDay(date:Date,days:number):Date { const [year,month,day]=localDateString(date).split('-').map(Number);return new Date(Date.UTC(year,month-1,day+days,12)) }
function projectedCardPaymentDate(occurrenceDate:string,closingDay:number,paymentDueDay:number):string{
 const [year,month,day]=occurrenceDate.split('-').map(Number)
 const closingMonthOffset=day>closingDay?1:0
 const closingMonth=new Date(Date.UTC(year,month-1+closingMonthOffset,1,12))
 const dueMonthOffset=paymentDueDay<=closingDay?1:0
 const dueMonth=new Date(Date.UTC(closingMonth.getUTCFullYear(),closingMonth.getUTCMonth()+dueMonthOffset,1,12))
 const lastDay=new Date(Date.UTC(dueMonth.getUTCFullYear(),dueMonth.getUTCMonth()+1,0)).getUTCDate()
 return localDateString(new Date(Date.UTC(dueMonth.getUTCFullYear(),dueMonth.getUTCMonth(),Math.min(paymentDueDay,lastDay),12)),'UTC')
}
function accountBalances(accounts:FinancialAccount[],transactions:FinancialTransaction[]) {
 const result=new Map<string,number>()
 for(const account of accounts){
  if(account.deleted_at!==null||account.archivedAt!=null||account.type==='credit')continue
  const current=result.get(account.openingBalance.currency)??0
  result.set(account.openingBalance.currency,safeAdd(current,calculateAccountBalance(account,transactions),'Account balance'))
 }
 return result
}
/** Builds deterministic daily cashflow projections; no FX conversion or speculative income is invented. */
export function buildCashflowForecast(input:{
 accounts:FinancialAccount[]
 transactions:FinancialTransaction[]
 recurring:RecurringTransaction[]
 obligations:FinancialObligation[]
 referenceDate?:Date
 days?:number
}):CashflowForecast[] {
 const reference=input.referenceDate??new Date()
 const horizon=input.days??90
 if(!Number.isFinite(reference.getTime()))throw new TypeError('Reference date is invalid.')
 if(!Number.isInteger(horizon)||horizon<1||horizon>366)throw new RangeError('Forecast horizon must be between 1 and 366 days.')
 const start=localDateString(reference)
 const end=localDateString(shiftDay(reference,horizon-1))
 const balances=accountBalances(input.accounts,input.transactions)
 const occurrences:RecurringForecastOccurrence[]=forecastRecurringOccurrences(input.recurring,start,end)
 const events:CashflowEvent[]=[]
 for(const occurrence of occurrences){
  const plannedSource = occurrence.frequency === 'once' ? 'one-time' : 'recurring'
  const representedByObligation = occurrence.kind === 'expense' && input.obligations.some(item =>
   item.deleted_at === null && item.status === 'pending' &&
   item.dueOn === occurrence.dueOn &&
   item.amount.currency === occurrence.amount.currency &&
   item.amount.minorUnits === occurrence.amount.minorUnits &&
   (item.accountId === null || item.accountId === occurrence.accountId) &&
   normalizeTitle(item.title) === normalizeTitle(occurrence.title)
  )
  if(representedByObligation)continue
  const account=input.accounts.find(item=>item.id===occurrence.accountId)
  if(!account||account.archivedAt!=null||account.deleted_at!==null)continue
  if(occurrence.kind==='transfer'){
   const destination=input.accounts.find(item=>item.id===occurrence.destinationAccountId&&item.archivedAt==null&&item.deleted_at===null)
   if(!destination||destination.type==='credit'||destination.openingBalance.currency!==occurrence.amount.currency)continue
   events.push({date:occurrence.dueOn,title:occurrence.title,currency:occurrence.amount.currency,amountMinorUnits:occurrence.amount.minorUnits,direction:'out',source:plannedSource,kind:'transfer',accountId:account.id})
   events.push({date:occurrence.dueOn,title:occurrence.title,currency:occurrence.amount.currency,amountMinorUnits:occurrence.amount.minorUnits,direction:'in',source:'recurring',kind:'transfer',accountId:destination.id})
  }else if(occurrence.kind==='income'&&account.type!=='credit'){
   events.push({date:occurrence.dueOn,title:occurrence.title,currency:occurrence.amount.currency,amountMinorUnits:occurrence.amount.minorUnits,direction:'in',source:plannedSource,kind:'income',accountId:account.id})
  }else if(occurrence.kind==='expense'&&account.type!=='credit'){
   events.push({date:occurrence.dueOn,title:occurrence.title,currency:occurrence.amount.currency,amountMinorUnits:occurrence.amount.minorUnits,direction:'out',source:plannedSource,kind:'expense',accountId:account.id})
  }else if(occurrence.kind==='expense'&&account.type==='credit'&&account.statementClosingDay&&account.paymentDueDay){
   const paymentDate=projectedCardPaymentDate(occurrence.dueOn,account.statementClosingDay,account.paymentDueDay)
   if(paymentDate>=start&&paymentDate<=end)events.push({date:paymentDate,title:account.name+' · '+occurrence.title,currency:occurrence.amount.currency,amountMinorUnits:occurrence.amount.minorUnits,direction:'out',source:'card-statement',kind:'expense',accountId:account.id})
  }
 }
 for(const obligation of input.obligations){
  if(obligation.deleted_at!==null||obligation.status!=='pending'||obligation.dueOn<start||obligation.dueOn>end)continue
  const linked=obligation.accountId?input.accounts.find(item=>item.id===obligation.accountId):undefined
  if(linked?.type==='credit')continue
  events.push({date:obligation.dueOn,title:obligation.title,currency:obligation.amount.currency,amountMinorUnits:obligation.amount.minorUnits,direction:'out',source:'obligation',kind:'expense',accountId:obligation.accountId})
 }
 for(const card of input.accounts.filter(item=>item.type==='credit'&&item.archivedAt==null&&item.deleted_at===null)){
  const statement=buildLatestCardStatement(card,input.transactions,reference)
  if(!statement||statement.paymentDueDate<start||statement.paymentDueDate>end||statement.statementBalanceMinorUnits<=0)continue
  const normalizedCardName=normalizeTitle(card.name)
  const paymentAlreadyListed=input.obligations.some(item=>item.deleted_at===null&&item.status==='pending'&&item.dueOn===statement.paymentDueDate&&item.amount.currency===statement.currency&&item.amount.minorUnits===statement.statementBalanceMinorUnits&&(item.accountId===card.id||(normalizedCardName.length>0&&normalizeTitle(item.title).includes(normalizedCardName))))
  if(!paymentAlreadyListed)events.push({date:statement.paymentDueDate,title:card.name+' · ekstre ödemesi',currency:statement.currency,amountMinorUnits:statement.statementBalanceMinorUnits,direction:'out',source:'card-statement',kind:'expense',accountId:null})
 }
 const currencies=new Set([...balances.keys(),...events.map(item=>item.currency)])
 return [...currencies].sort().map(currency=>{
  const starting=balances.get(currency)??0
  const selected=events.filter(item=>item.currency===currency).sort((a,b)=>a.date.localeCompare(b.date)||a.title.localeCompare(b.title,'tr-TR'))
  let balance=starting,lowest=starting,lowestDate=start
  const days:CashflowDay[]=[]
  for(let offset=0;offset<horizon;offset++){
   const date=localDateString(shiftDay(reference,offset))
   const opening=balance
   const movement=selected.filter(item=>item.date===date).reduce((sum,item)=>safeAdd(sum,item.direction==='in'?item.amountMinorUnits:-item.amountMinorUnits,'Daily cashflow'),0)
   balance=safeAdd(balance,movement,'Forecast balance')
   days.push({date,currency,openingBalanceMinorUnits:opening,movementMinorUnits:movement,closingBalanceMinorUnits:balance})
   if(balance<lowest){lowest=balance;lowestDate=date}
  }
  return {currency,startingBalanceMinorUnits:starting,events:selected,days,lowestBalanceMinorUnits:lowest,lowestBalanceDate:lowestDate}
 })
}

/** Daily discretionary allowance after current reserves; clamps negative balances to zero. */
export function calculateDailySpendable(freeBalanceMinorUnits:number,referenceDate=new Date(),nextIncomeDate:string|null=null):{minorUnits:number;daysRemaining:number;periodEnd:string}{
 if(!Number.isSafeInteger(freeBalanceMinorUnits))throw new RangeError('Free balance must use safe integer minor units.')
 if(!Number.isFinite(referenceDate.getTime()))throw new TypeError('Reference date is invalid.')
 const today=localDateString(referenceDate)
 const [y,m,d]=today.split('-').map(Number)
 const monthEndDay=new Date(Date.UTC(y,m,0)).getUTCDate()
 let end=y+'-'+String(m).padStart(2,'0')+'-'+String(monthEndDay).padStart(2,'0')
 if(nextIncomeDate&&/^\d{4}-\d{2}-\d{2}$/.test(nextIncomeDate)&&nextIncomeDate>=today&&nextIncomeDate<end)end=nextIncomeDate
 const [ey,em,ed]=end.split('-').map(Number)
 const daysRemaining=Math.max(1,Math.round((Date.UTC(ey,em-1,ed)-Date.UTC(y,m-1,d))/86400000)+1)
 return {minorUnits:Math.floor(Math.max(0,freeBalanceMinorUnits)/daysRemaining),daysRemaining,periodEnd:end}
}

export interface BudgetRecommendation {
 categoryId:string
 currency:Money['currency']
 averageMonthlyMinorUnits:number
 recommendedMinorUnits:number
 monthsObserved:number
 monthlyTotals:number[]
}
/** Uses the three completed local calendar months; current partial month is deliberately excluded. */
export function recommendBudgetsFromHistory(transactions:FinancialTransaction[],referenceDate=new Date()):BudgetRecommendation[]{
 if(!Number.isFinite(referenceDate.getTime()))throw new TypeError('Reference date is invalid.')
 const current=localMonthKey(referenceDate)
 const [year,month]=current.split('-').map(Number)
 const monthKeys=Array.from({length:3},(_,index)=>{const date=new Date(Date.UTC(year,month-1-(3-index),1,12));return date.getUTCFullYear()+'-'+String(date.getUTCMonth()+1).padStart(2,'0')})
 const grouped=new Map<string,number[]>()
 for(const transaction of transactions){
  if(transaction.deleted_at!==null||transaction.kind!=='expense'||!transaction.categoryId)continue
  const key=localMonthKey(new Date(transaction.occurredAt))
  if(!monthKeys.includes(key))continue
  const groupKey=transaction.categoryId+'|'+transaction.amount.currency
  const totals=grouped.get(groupKey)??[0,0,0]
  const index=monthKeys.indexOf(key)
  totals[index]=safeAdd(totals[index],transaction.amount.minorUnits,'Budget history')
  grouped.set(groupKey,totals)
 }
 return [...grouped.entries()].map(([key,totals])=>{
  const [categoryId,currency]=key.split('|')
  const total=totals.reduce((sum,value)=>safeAdd(sum,value,'Budget average'),0)
  const average=Number((BigInt(total)+2n)/3n)
  const recommended=Number((BigInt(average)*110n+99n)/100n)
  if(!Number.isSafeInteger(average)||!Number.isSafeInteger(recommended))throw new RangeError('Recommended budget exceeds the safe integer range.')
  return {categoryId,currency,averageMonthlyMinorUnits:average,recommendedMinorUnits:recommended,monthsObserved:totals.filter(value=>value>0).length,monthlyTotals:totals}
 }).filter(item=>item.monthsObserved>=2).sort((a,b)=>b.recommendedMinorUnits-a.recommendedMinorUnits)
}

export function calculateBudgetTrend(monthlyTotals:number[],limitMinorUnits:number):{averageMinorUnits:number;overLimitMonths:number;trend:'rising'|'falling'|'stable'}{
 if(!Number.isSafeInteger(limitMinorUnits)||limitMinorUnits<=0)throw new RangeError('Budget limit must be positive minor units.')
 if(monthlyTotals.length===0||monthlyTotals.some(value=>!Number.isSafeInteger(value)||value<0))throw new RangeError('Monthly totals must be non-negative safe integers.')
 const total=monthlyTotals.reduce((sum,value)=>safeAdd(sum,value,'Budget trend'),0)
 const average=Number((BigInt(total)+BigInt(monthlyTotals.length)-1n)/BigInt(monthlyTotals.length))
 const first=monthlyTotals[0],last=monthlyTotals[monthlyTotals.length-1]
 const trend=BigInt(last)*10n>BigInt(first)*11n?'rising':BigInt(last)*10n<BigInt(first)*9n?'falling':'stable'
 return {averageMinorUnits:average,overLimitMonths:monthlyTotals.filter(value=>value>limitMinorUnits).length,trend}
}
