import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { closeDatabaseForTests, getDatabase } from '../database/db'
import { newRecordMetadata } from '../../domain/record'
import { IndexedDbSyncOutboxRepository, orderPendingMutations, persistLocalMutation } from './indexeddb-sync-outbox'

afterEach(async () => {
  await closeDatabaseForTests()
  indexedDB.deleteDatabase('compound-local')
})

describe('IndexedDB sync outbox', () => {
  it('atomically stores a new record and a create operation', async () => {
    const record = { ...newRecordMetadata(new Date('2026-12-10T10:00:00.000Z')), name: 'Main' }
    const entry = await persistLocalMutation('accounts', record, new Date('2026-12-10T10:00:01.000Z'))
    const database = await getDatabase()
    expect(await database.get('accounts', record.id)).toEqual(record)
    expect(entry.baseUpdatedAt).toBeNull()
    expect(await database.get('syncOutbox', entry.operationId)).toEqual(entry)
  })

  it('captures the previous version when an existing record is edited', async () => {
    const original = { ...newRecordMetadata(new Date('2026-12-10T08:00:00.000Z')), name: 'Before' }
    await persistLocalMutation('accounts', original)
    const edited = { ...original, name: 'After', updated_at: '2026-12-10T09:00:00.000Z' }
    const edit = await persistLocalMutation('accounts', edited)
    expect(edit.baseUpdatedAt).toBe(original.updated_at)
  })

  it('orders same-record mutations by version dependency even when timestamps tie', () => {
    const first = { operationId: 'z-first', recordType: 'accounts' as const, recordId: 'same', baseUpdatedAt: null,
      record: { ...newRecordMetadata(new Date('2026-12-10T10:00:00.000Z')), id: 'same', updated_at: '2026-12-10T10:00:00.000Z' },
      createdAt: '2026-12-10T10:00:00.000Z', attempts: 0, lastAttemptAt: null, lastError: null }
    const second = { ...first, operationId: 'a-second', baseUpdatedAt: first.record.updated_at,
      record: { ...first.record, updated_at: '2026-12-10T10:00:01.000Z' } }
    expect(orderPendingMutations([second, first]).map(item => item.operationId)).toEqual(['z-first', 'a-second'])
  })

  it('records retry attempts and clears an acknowledged operation', async () => {
    const record = { ...newRecordMetadata(), name: 'Account' }
    const entry = await persistLocalMutation('accounts', record)
    const repository = new IndexedDbSyncOutboxRepository()
    await repository.recordAttempt(entry.operationId, new Date('2026-12-10T11:00:00.000Z'), 'network')
    expect((await repository.listPending())[0]).toMatchObject({ attempts: 1, lastError: 'network' })
    await repository.acknowledge(entry.operationId)
    expect(await repository.listPending()).toHaveLength(0)
  })

  it('stores both sides of a conflict until explicitly removed', async () => {
    const record = newRecordMetadata()
    const repository = new IndexedDbSyncOutboxRepository()
    await repository.saveConflict({
      recordType: 'transactions',
      recordId: record.id,
      baseUpdatedAt: record.updated_at,
      local: { ...record },
      remote: null,
      detectedAt: '2026-12-10T12:00:00.000Z'
    })
    const conflicts = await repository.listConflicts()
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0].remote).toBeNull()
    await repository.removeConflict(conflicts[0].conflictId)
    expect(await repository.listConflicts()).toHaveLength(0)
  })
})
