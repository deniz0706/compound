import 'fake-indexeddb/auto'
import { afterAll, describe, expect, it } from 'vitest'
import { closeDatabaseForTests } from './db'
import { IndexedDbAccountRepository } from './account-repository'
import type { FinancialAccount } from '../../domain/account'

const account: FinancialAccount = {
  id: 'b3b3f48d-4a2f-4f12-8d71-123456789abc',
  created_at: '2026-12-09T10:00:00.000Z',
  updated_at: '2026-12-09T10:00:00.000Z',
  deleted_at: null,
  owner_id: null,
  name: 'Nakit',
  type: 'cash',
  openingBalance: { minorUnits: 250000, currency: 'TRY' },
  institution: null
}

afterAll(async () => closeDatabaseForTests())

describe('IndexedDbAccountRepository', () => {
  it('saves and lists active accounts', async () => {
    const repository = new IndexedDbAccountRepository()
    await repository.save(account)
    expect(await repository.findActive()).toContainEqual(account)
  })

  it('soft deletes accounts', async () => {
    const repository = new IndexedDbAccountRepository()
    await repository.softDelete(account.id, new Date('2026-12-09T11:00:00.000Z'))
    expect(await repository.findActive()).toHaveLength(0)
  })
})