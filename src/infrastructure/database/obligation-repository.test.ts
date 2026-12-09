import 'fake-indexeddb/auto'
import { afterAll, describe, expect, it } from 'vitest'
import { closeDatabaseForTests } from './db'
import { IndexedDbObligationRepository } from './obligation-repository'
import type { FinancialObligation } from '../../domain/obligation'

const obligation: FinancialObligation = {
  id: 'obligation-1',
  created_at: '2026-12-09T10:00:00.000Z',
  updated_at: '2026-12-09T10:00:00.000Z',
  deleted_at: null,
  owner_id: null,
  title: 'Kira',
  amount: { minorUnits: 1250000, currency: 'TRY' },
  dueOn: '2026-12-15',
  accountId: null,
  status: 'pending',
  note: null
}

afterAll(async () => closeDatabaseForTests())

describe('IndexedDbObligationRepository', () => {
  it('saves and lists obligations by due date', async () => {
    const repository = new IndexedDbObligationRepository()
    await repository.save(obligation)
    await repository.save({ ...obligation, id: 'obligation-2', title: 'Elektrik', dueOn: '2026-12-10' })
    expect((await repository.findActive()).map(item => item.title)).toEqual(['Elektrik', 'Kira'])
  })

  it('soft deletes an obligation', async () => {
    const repository = new IndexedDbObligationRepository()
    await repository.softDelete(obligation.id, new Date('2026-12-09T11:00:00.000Z'))
    expect(await repository.findActive()).toHaveLength(1)
  })
})
