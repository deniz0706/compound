import { describe, expect, it } from 'vitest'
import { filterTransactions, recentTransactions } from './transaction-filters'
import { createSystemCategories } from './category'
import { newRecordMetadata } from './record'
import type { FinancialAccount } from './account'
import type { FinancialTransaction } from './transaction'

const accounts: FinancialAccount[] = [
  { ...newRecordMetadata(), id: 'bank', name: 'Günlük hesap', type: 'bank', openingBalance: { minorUnits: 10000, currency: 'TRY' }, institution: null },
  { ...newRecordMetadata(), id: 'cash', name: 'Cüzdan', type: 'cash', openingBalance: { minorUnits: 5000, currency: 'TRY' }, institution: null }
]
const categories = createSystemCategories()
const market = categories.find(item => item.name === 'Market' && item.kind === 'expense')!
const rows: FinancialTransaction[] = [
  { ...newRecordMetadata(), id: 'market', kind: 'expense', amount: { minorUnits: 1250, currency: 'TRY' }, title: 'Migros alışveriş', categoryId: market.id, accountId: 'bank', destinationAccountId: null, occurredAt: '2026-12-10T10:00:00.000Z', note: 'Haftalık' },
  { ...newRecordMetadata(), id: 'salary', kind: 'income', amount: { minorUnits: 50000, currency: 'TRY' }, title: 'Maaş', categoryId: categories.find(item => item.name === 'Maaş')!.id, accountId: 'bank', destinationAccountId: null, occurredAt: '2026-12-09T10:00:00.000Z', note: null },
  { ...newRecordMetadata(), id: 'transfer', kind: 'transfer', amount: { minorUnits: 1000, currency: 'TRY' }, title: 'Cüzdana', categoryId: null, accountId: 'bank', destinationAccountId: 'cash', occurredAt: '2026-12-08T10:00:00.000Z', note: null }
]

describe('transaction filters', () => {
  it('searches Turkish titles, category names, account names and notes', () => {
    expect(filterTransactions(rows, accounts, categories, { search: 'migros', kind: 'all', accountId: 'all' }).map(item => item.id)).toEqual(['market'])
    expect(filterTransactions(rows, accounts, categories, { search: 'market', kind: 'all', accountId: 'all' }).map(item => item.id)).toEqual(['market'])
    expect(filterTransactions(rows, accounts, categories, { search: 'haftalık', kind: 'all', accountId: 'all' }).map(item => item.id)).toEqual(['market'])
  })

  it('filters by kind and either side of a transfer account', () => {
    expect(filterTransactions(rows, accounts, categories, { search: '', kind: 'income', accountId: 'all' }).map(item => item.id)).toEqual(['salary'])
    expect(filterTransactions(rows, accounts, categories, { search: '', kind: 'all', accountId: 'cash' }).map(item => item.id)).toEqual(['transfer'])
  })

  it('returns a bounded recent slice and rejects invalid limits', () => {
    expect(recentTransactions(rows, 2).map(item => item.id)).toEqual(['market', 'salary'])
    expect(() => recentTransactions(rows, -1)).toThrow()
  })
})

import {paginate} from './transaction-filters'
describe('transaction pagination',()=>{
 it('returns a stable page window and clamps an oversized page',()=>{
  const result=paginate(Array.from({length:121},(_,i)=>i),3,50)
  expect(result).toMatchObject({page:3,totalItems:121,totalPages:3})
  expect(result.items).toHaveLength(21)
  expect(result.items[0]).toBe(100)
  expect(result.items[20]).toBe(120)
  expect(paginate([1,2],9,1)).toMatchObject({items:[2],page:2,totalPages:2})
 })
 it('rejects invalid page parameters',()=>{
  expect(()=>paginate([1],0,10)).toThrow(RangeError)
  expect(()=>paginate([1],1,0)).toThrow(RangeError)
 })
})

describe('transaction tag search',()=>{
 it('matches a transaction by its label',()=>{
  const item={...rows[0],id:'labelled',tags:['market','family']}
  expect(filterTransactions([item],[],[],{search:'family',kind:'all',accountId:'all'})).toEqual([item])
 })
})

describe('currency-aware amount filtering',()=>{
 it('applies amount bounds only to the selected currency',()=>{
  const mixed=[{...rows[0],id:'try-amount',amount:{minorUnits:1000,currency:'TRY'}},{...rows[0],id:'usd-amount',amount:{minorUnits:1000,currency:'USD'}}]
  expect(filterTransactions(mixed,accounts,categories,{search:'',kind:'all',accountId:'all',minimumMinorUnits:900,amountCurrency:'USD'}).map(item=>item.id)).toEqual(['usd-amount'])
 })
})
