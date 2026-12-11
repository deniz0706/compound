import { describe, expect, it } from 'vitest'
import { createMoney } from './money'
import { newRecordMetadata } from './record'
import { getRecognizedTransactionAmountMinorUnits, validateTransaction, type FinancialTransaction } from './transaction'

const base: FinancialTransaction = {
  id: '7f4e5f8c-6f7c-4a7a-9b0c-123456789abc',
  created_at: '2026-12-09T10:00:00.000Z',
  updated_at: '2026-12-09T10:00:00.000Z',
  deleted_at: null,
  owner_id: null,
  kind: 'expense',
  amount: createMoney(100, 'TRY'),
  title: 'Kahve',
  categoryId: null,
  accountId: 'account-1',
  destinationAccountId: null,
  occurredAt: '2026-12-09T10:00:00.000Z',
  note: null
}

describe('transaction validation', () => {
  it('accepts a valid expense', () => expect(() => validateTransaction(base)).not.toThrow())
  it('requires a destination for transfers', () => {
    expect(() => validateTransaction({ ...base, kind: 'transfer' })).toThrow()
  })
  it('rejects transfers to the same account', () => {
    expect(() => validateTransaction({ ...base, kind: 'transfer', destinationAccountId: base.accountId })).toThrow()
  })
  it('accepts an installment plan whose parts equal the purchase amount', () => {
    const installments = [3334, 3333, 3333].map((amountMinorUnits, index) => ({ dueOn: `2027-0${index + 1}-10`, amountMinorUnits, status: 'pending' as const, paidAt: null }))
    expect(() => validateTransaction({ ...base, amount: createMoney(10000, 'TRY'), installmentPlan: { count: 3, firstDueOn: '2027-01-10', installments } })).not.toThrow()
  })
  it('rejects installment plans on non-expense transactions', () => {
    const installments = [5000, 5000].map((amountMinorUnits, index) => ({ dueOn: `2027-0${index + 1}-10`, amountMinorUnits, status: 'pending' as const, paidAt: null }))
    expect(() => validateTransaction({ ...base, kind: 'income', amount: createMoney(10000, 'TRY'), installmentPlan: { count: 2, firstDueOn: '2027-01-10', installments } })).toThrow()
  })
  it('rejects zero and negative amounts', () => {
    expect(() => validateTransaction({ ...base, amount: createMoney(0, 'TRY') })).toThrow()
  })
})

describe('transaction labels and splits',()=>{
 const base:FinancialTransaction={...newRecordMetadata(),kind:'expense',amount:{minorUnits:10000,currency:'TRY'},title:'Market',categoryId:null,accountId:'cash',destinationAccountId:null,occurredAt:'2026-12-10T12:00:00.000Z',note:null}
 it('accepts valid tags and split amounts summing to the original amount',()=>{
  expect(()=>validateTransaction({...base,tags:['market','weekly'],splits:[{categoryId:'food',amountMinorUnits:7000},{categoryId:'home',amountMinorUnits:3000}]})).not.toThrow()
 })
 it('rejects unbalanced or non-positive splits',()=>{
  expect(()=>validateTransaction({...base,splits:[{categoryId:'food',amountMinorUnits:7000},{categoryId:'home',amountMinorUnits:2000}]})).toThrow(RangeError)
  expect(()=>validateTransaction({...base,splits:[{categoryId:'food',amountMinorUnits:0},{categoryId:'home',amountMinorUnits:10000}]})).toThrow(RangeError)
 })
 it('rejects splits on transfers and malformed tags',()=>{
  expect(()=>validateTransaction({...base,kind:'transfer',destinationAccountId:'other',splits:[{categoryId:null,amountMinorUnits:5000},{categoryId:null,amountMinorUnits:5000}]})).toThrow(TypeError)
  expect(()=>validateTransaction({...base,tags:['']})).toThrow(TypeError)
 })
})

describe('debt transaction accounting', () => {
  const allocation = { debtId: 'debt-1', stage: 'repayment' as const, direction: 'payable' as const, principalMinorUnits: 8000, interestMinorUnits: 1500, feeMinorUnits: 500 }
  it('recognizes only interest and fees while preserving the full cash movement', () => {
    const repayment = { ...base, amount: createMoney(10000, 'TRY'), debtAllocation: allocation }
    expect(() => validateTransaction(repayment)).not.toThrow()
    expect(repayment.amount.minorUnits).toBe(10000)
    expect(getRecognizedTransactionAmountMinorUnits(repayment)).toBe(2000)
  })
  it('does not recognize borrowed or lent principal as income or expense', () => {
    const borrowed = { ...base, kind: 'income' as const, amount: createMoney(50000, 'TRY'), debtAllocation: { debtId: 'loan', stage: 'origination' as const, direction: 'payable' as const, principalMinorUnits: 50000, interestMinorUnits: 0, feeMinorUnits: 0 } }
    const lent = { ...base, amount: createMoney(50000, 'TRY'), debtAllocation: { debtId: 'lent', stage: 'origination' as const, direction: 'receivable' as const, principalMinorUnits: 50000, interestMinorUnits: 0, feeMinorUnits: 0 } }
    expect(getRecognizedTransactionAmountMinorUnits(borrowed)).toBe(0)
    expect(getRecognizedTransactionAmountMinorUnits(lent)).toBe(0)
  })
  it('rejects mismatched direction, amount, negative components, and category splits', () => {
    const repayment = { ...base, amount: createMoney(10000, 'TRY'), debtAllocation: allocation }
    expect(() => validateTransaction({ ...repayment, kind: 'income' })).toThrow()
    expect(() => validateTransaction({ ...repayment, debtAllocation: { ...allocation, feeMinorUnits: 1000 } })).toThrow()
    expect(() => validateTransaction({ ...repayment, debtAllocation: { ...allocation, principalMinorUnits: -1 } })).toThrow()
    expect(() => validateTransaction({ ...repayment, splits: [{ categoryId: null, amountMinorUnits: 5000 }, { categoryId: null, amountMinorUnits: 5000 }] })).toThrow()
  })
})

describe('asset trade transaction allocation', () => {
  const principal = {
    ...base,
    kind: 'expense' as const,
    amount: createMoney(300000, 'USD'),
    categoryId: null,
    assetTradeAllocation: {
      tradeId: 'trade-1', holdingId: 'btc', side: 'buy' as const, role: 'principal' as const,
      quantityScaled: 2_000_000, grossMinorUnits: 300000, feeMinorUnits: 500
    }
  }
  it('keeps trade principal in cash movement but excludes it from recognized income/expense', () => {
    expect(() => validateTransaction(principal)).not.toThrow()
    expect(principal.amount.minorUnits).toBe(300000)
    expect(getRecognizedTransactionAmountMinorUnits(principal)).toBe(0)
  })
  it('recognizes a separately linked trade fee as an ordinary expense', () => {
    const fee = { ...principal, id: 'fee-1', amount: createMoney(500, 'USD'), title: 'Varlık işlem masrafı',
      assetTradeAllocation: { ...principal.assetTradeAllocation, role: 'fee' as const } }
    expect(() => validateTransaction(fee)).not.toThrow()
    expect(getRecognizedTransactionAmountMinorUnits(fee)).toBe(500)
  })
  it('rejects principal rows with the wrong direction, amount, category, or split', () => {
    expect(() => validateTransaction({ ...principal, kind: 'income' })).toThrow()
    expect(() => validateTransaction({ ...principal, amount: createMoney(299999, 'USD') })).toThrow()
    expect(() => validateTransaction({ ...principal, categoryId: 'food' })).toThrow()
    expect(() => validateTransaction({ ...principal, splits: [{ categoryId: null, amountMinorUnits: 150000 }, { categoryId: null, amountMinorUnits: 150000 }] })).toThrow()
  })
  it('rejects zero-fee rows and trade rows imported as statement items', () => {
    const fee = { ...principal, amount: createMoney(0, 'USD'), assetTradeAllocation: { ...principal.assetTradeAllocation, role: 'fee' as const, feeMinorUnits: 0 } }
    expect(() => validateTransaction(fee)).toThrow()
    expect(() => validateTransaction({ ...principal, importBatchId: 'batch', importHash: 'hash' })).toThrow()
  })
})
