import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { closeDatabaseForTests, getDatabase } from './db'
import { IndexedDbObligationRepository } from './obligation-repository'
import type { FinancialObligation } from '../../domain/obligation'

const obligation: FinancialObligation = {
  id: 'obligation-1', created_at: '2026-12-09T10:00:00.000Z', updated_at: '2026-12-09T10:00:00.000Z',
  deleted_at: null, owner_id: null, title: 'Kira',
  amount: { minorUnits: 1250000, currency: 'TRY' }, dueOn: '2026-12-15',
  accountId: null, status: 'pending', note: null
}

afterAll(async () => closeDatabaseForTests())

describe('IndexedDbObligationRepository', () => {
  beforeEach(async () => {
    await closeDatabaseForTests()
    const db = await getDatabase()
    const tx = db.transaction(['accounts','obligations','syncOutbox'], 'readwrite')
    await tx.objectStore('accounts').clear()
    await tx.objectStore('obligations').clear()
    await tx.objectStore('syncOutbox').clear()
    await tx.done
  })

  it('saves and lists obligations by due date', async () => {
    const repository = new IndexedDbObligationRepository()
    await repository.save(obligation)
    await repository.save({ ...obligation, id: 'obligation-2', title: 'Elektrik', dueOn: '2026-12-10' })
    expect((await repository.findActive()).map(item => item.title)).toEqual(['Elektrik', 'Kira'])
    expect(await (await getDatabase()).get('obligations', 'obligation-1')).toMatchObject({ origin: { kind: 'manual' }, sourceKey: 'manual:obligation-1' })
    const db = await getDatabase()
    expect(await db.getAll('syncOutbox')).toHaveLength(2)
  })

  it('requires a linked account to exist and use the same currency', async () => {
    const repository = new IndexedDbObligationRepository()
    const linked = { ...obligation, accountId: 'rent-account' }
    await expect(repository.save(linked)).rejects.toThrow(/hesabı bulunamadı/)
    const db = await getDatabase()
    await db.put('accounts', {
      id: 'rent-account', created_at: obligation.created_at, updated_at: obligation.updated_at,
      deleted_at: null, owner_id: null, name: 'EUR hesabı', type: 'bank',
      openingBalance: { minorUnits: 1000, currency: 'EUR' }, institution: null
    })
    await expect(repository.save(linked)).rejects.toThrow(/para birimleri eşleşmiyor/)
    expect(await db.getAll('obligations')).toHaveLength(0)
  })

  it('soft deletes an obligation', async () => {
    const repository = new IndexedDbObligationRepository()
    await repository.save(obligation)
    await repository.softDelete(obligation.id, new Date('2026-12-09T11:00:00.000Z'))
    expect(await repository.findActive()).toHaveLength(0)
    const db = await getDatabase()
    expect(await db.getAll('syncOutbox')).toHaveLength(2)
  })

  it('rejects two commitment records for the same source occurrence', async () => {
    const repository = new IndexedDbObligationRepository()
    const origin = { kind: 'recurring' as const, templateId: 'rent-template', dueOn: '2026-12-15' }
    await repository.save({ ...obligation, origin })
    await expect(repository.save({ ...obligation, id: 'duplicate-occurrence', origin })).rejects.toBeDefined()
    const db = await getDatabase()
    expect(await db.getAll('obligations')).toHaveLength(1)
    expect(await db.getAll('syncOutbox')).toHaveLength(1)
  })

})
