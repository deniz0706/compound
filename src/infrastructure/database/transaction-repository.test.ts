import 'fake-indexeddb/auto'
import { afterAll, describe, expect, it } from 'vitest'
import { closeDatabaseForTests } from './db'
import { IndexedDbTransactionRepository } from './transaction-repository'
import type { FinancialTransaction } from '../../domain/transaction'

const sample: FinancialTransaction = {
  id: '7f4e5f8c-6f7c-4a7a-9b0c-123456789abc',
  created_at: '2026-12-09T10:00:00.000Z',
  updated_at: '2026-12-09T10:00:00.000Z',
  deleted_at: null,
  owner_id: null,
  kind: 'expense',
  amount: { minorUnits: 1250, currency: 'TRY' },
  title: 'Test harcaması',
  categoryId: null,
  accountId: 'account-local',
  destinationAccountId: null,
  occurredAt: '2026-12-09T10:00:00.000Z',
  note: null
}

afterAll(async () => {
  await closeDatabaseForTests()
})

describe('IndexedDbTransactionRepository', () => {
  it('persists a transaction and returns active records', async () => {
    const repository = new IndexedDbTransactionRepository()
    await repository.save(sample)
    const records = await repository.findActive()
    expect(records.some(record => record.id === sample.id)).toBe(true)
  })

  it('soft-deletes without physically removing the record', async () => {
    const repository = new IndexedDbTransactionRepository()
    await repository.softDelete(sample.id, new Date('2026-12-09T11:00:00.000Z'))
    expect(await repository.findById(sample.id)).toMatchObject({
      id: sample.id,
      deleted_at: '2026-12-09T11:00:00.000Z'
    })
    expect((await repository.findActive()).some(record => record.id === sample.id)).toBe(false)
  })
})
