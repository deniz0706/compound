import { describe, expect, it } from 'vitest'
import { createMoney } from './money'
import { validateTransaction, type FinancialTransaction } from './transaction'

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
  it('rejects zero and negative amounts', () => {
    expect(() => validateTransaction({ ...base, amount: createMoney(0, 'TRY') })).toThrow()
  })
})
