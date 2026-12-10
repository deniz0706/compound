import { describe, expect, it } from 'vitest'
import { advanceRecurringTemplate, forecastRecurringOccurrences, getDueRecurringOccurrences, validateRecurringTransaction, type RecurringTransaction } from './recurring-transaction'
const base: RecurringTransaction = { id:'r1',created_at:'2026-12-01T00:00:00.000Z',updated_at:'2026-12-01T00:00:00.000Z',deleted_at:null,owner_id:null,title:'Kira',kind:'expense',amount:{minorUnits:100000,currency:'TRY'},accountId:'a1',categoryId:'Konut',frequency:'monthly',interval:1,nextDueOn:'2027-01-31',anchorDay:31,anchorMonth:1,endDate:null,status:'active',note:null }
describe('recurring transactions',()=>{
 it('preserves month-end anchors',()=>{const feb=advanceRecurringTemplate(base);const mar=advanceRecurringTemplate(feb);expect(feb.nextDueOn).toBe('2027-02-28');expect(mar.nextDueOn).toBe('2027-03-31')})
 it('supports weekly and leap-year annual schedules',()=>{expect(advanceRecurringTemplate({...base,frequency:'weekly',nextDueOn:'2027-01-01'}).nextDueOn).toBe('2027-01-08');expect(advanceRecurringTemplate({...base,frequency:'yearly',nextDueOn:'2028-02-29',anchorDay:29,anchorMonth:2}).nextDueOn).toBe('2029-02-28')})
 it('completes after end date',()=>{const a=advanceRecurringTemplate({...base,endDate:'2027-02-28'});expect(a.status).toBe('active');expect(advanceRecurringTemplate(a).status).toBe('completed')})
 it('supports transfer templates only with a distinct destination account', () => {
  const transfer = { ...base, kind: 'transfer' as const, destinationAccountId: 'a2', categoryId: null }
  expect(() => validateRecurringTransaction(transfer)).not.toThrow()
  expect(() => validateRecurringTransaction({ ...transfer, destinationAccountId: 'a1' })).toThrow()
  expect(() => validateRecurringTransaction({ ...transfer, destinationAccountId: null })).toThrow()
 })
 it('rejects invalid schedule data',()=>{expect(()=>validateRecurringTransaction({...base,interval:0})).toThrow();expect(()=>validateRecurringTransaction({...base,nextDueOn:'2027-02-30'})).toThrow();expect(()=>validateRecurringTransaction({...base,amount:{minorUnits:0,currency:'TRY'}})).toThrow()})
})
describe('recurring auto-post due schedule', () => {
 it('returns due occurrences only for enabled templates and caps catch-up at three', () => {
  const enabled = { ...base, autoPost: true, nextDueOn: '2026-09-30' }
  const rows = getDueRecurringOccurrences([enabled, { ...base, id: 'manual', autoPost: false }], '2026-12-10')
  expect(rows.map(row => row.dueOn)).toEqual(['2026-09-30','2026-10-31','2026-11-30'])
 })
 it('does not include future, paused or deleted templates', () => {
  expect(getDueRecurringOccurrences([
   { ...base, autoPost: true, nextDueOn: '2027-01-31' },
   { ...base, id: 'paused', autoPost: true, status: 'paused' },
   { ...base, id: 'deleted', autoPost: true, deleted_at: '2026-12-02T00:00:00.000Z' }
  ], '2026-12-10')).toEqual([])
 })
 it('validates the catch-up bound and calendar date', () => {
  expect(() => getDueRecurringOccurrences([base], '2026-02-30')).toThrow()
  expect(() => getDueRecurringOccurrences([base], '2026-12-10', 13)).toThrow()
 })
})
describe('recurring cash-flow forecast',()=> {
 it('expands active schedules inside the requested date range',()=> {
  const rows = forecastRecurringOccurrences([base], '2027-02-01', '2027-04-30')
  expect(rows.map(row=>row.dueOn)).toEqual(['2027-02-28','2027-03-31','2027-04-30'])
 })
 it('excludes paused, deleted, and out-of-range templates',()=> {
  const rows = forecastRecurringOccurrences([{...base,status:'paused'},{...base,id:'deleted',deleted_at:'2026-12-02T00:00:00.000Z'},{...base,id:'future',nextDueOn:'2028-01-01'}], '2027-01-01','2027-12-31')
  expect(rows).toEqual([])
 })
 it('stops at the configured end date',()=> {
  const rows = forecastRecurringOccurrences([{...base,endDate:'2027-02-28'}], '2027-01-01','2027-06-30')
  expect(rows.map(row=>row.dueOn)).toEqual(['2027-01-31','2027-02-28'])
 })
 it('rejects an inverted forecast range',()=> { expect(()=>forecastRecurringOccurrences([base],'2027-05-01','2027-04-01')).toThrow() })
})

describe('one-time income forecasts', () => {
 it('forecasts one expected income once and completes its template after advancement', () => {
  const oneTime = { ...base, kind: 'income' as const, categoryId: null, frequency: 'once' as const, nextDueOn: '2027-02-12', autoPost: false }
  expect(forecastRecurringOccurrences([oneTime], '2027-01-01', '2027-12-31').map(row => row.dueOn)).toEqual(['2027-02-12'])
  expect(advanceRecurringTemplate(oneTime).status).toBe('completed')
  expect(getDueRecurringOccurrences([{ ...oneTime, autoPost: true }], '2027-02-12')).toHaveLength(1)
  expect(getDueRecurringOccurrences([{ ...oneTime, autoPost: true, status: 'completed' }], '2027-02-12')).toHaveLength(0)
 })
})
