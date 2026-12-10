import { describe, expect, it } from 'vitest'
import { resolveSyncMutation, type PendingSyncMutation, type RemoteSyncSnapshot } from './sync'
import type { RecordMetadata } from './record'

interface TestRecord extends RecordMetadata { amount: number }

const base: TestRecord = {
  id: 'record-1',
  created_at: '2026-12-10T08:00:00.000Z',
  updated_at: '2026-12-10T08:00:00.000Z',
  deleted_at: null,
  owner_id: null,
  amount: 100
}
const local: TestRecord = { ...base, updated_at: '2026-12-10T09:00:00.000Z', amount: 125 }
const mutation: PendingSyncMutation<TestRecord> = {
  operationId: 'operation-1',
  recordType: 'transactions',
  recordId: base.id,
  baseUpdatedAt: base.updated_at,
  record: local,
  createdAt: local.updated_at
}

describe('resolveSyncMutation', () => {
  it('pushes a new record only when the remote record does not exist', () => {
    const create = { ...mutation, baseUpdatedAt: null }
    expect(resolveSyncMutation(create, null)).toEqual({ kind: 'push', mutation: create })
  })

  it('pushes an edit when the remote version still matches the edit base', () => {
    const remote: RemoteSyncSnapshot<TestRecord> = { revision: 4, lastOperationId: null, record: base }
    expect(resolveSyncMutation(mutation, remote)).toEqual({ kind: 'push', mutation })
  })

  it('recognizes a mutation already applied remotely', () => {
    const remote: RemoteSyncSnapshot<TestRecord> = { revision: 5, lastOperationId: mutation.operationId, record: local }
    expect(resolveSyncMutation(mutation, remote)).toEqual({ kind: 'already-applied', revision: 5 })
  })

  it('does not mistake a coincidentally equal timestamp for an acknowledged operation', () => {
    const remote: RemoteSyncSnapshot<TestRecord> = {
      revision: 5,
      lastOperationId: 'different-operation',
      record: local
    }
    expect(resolveSyncMutation(mutation, remote).kind).toBe('conflict')
  })

  it('preserves both versions when both devices changed the same record', () => {
    const remote: RemoteSyncSnapshot<TestRecord> = {
      revision: 6,
      lastOperationId: 'other-operation',
      record: { ...base, updated_at: '2026-12-10T08:30:00.000Z', amount: 110 }
    }
    const result = resolveSyncMutation(mutation, remote, new Date('2026-12-10T10:00:00.000Z'))
    expect(result.kind).toBe('conflict')
    if (result.kind !== 'conflict') throw new Error('Expected conflict')
    expect(result.conflict.local.amount).toBe(125)
    expect(result.conflict.remote?.amount).toBe(110)
    expect(result.conflict.detectedAt).toBe('2026-12-10T10:00:00.000Z')
  })

  it('treats a missing remote record after an existing base as a conflict', () => {
    expect(resolveSyncMutation(mutation, null).kind).toBe('conflict')
  })

  it('rejects mismatched IDs and invalid remote revisions', () => {
    expect(() => resolveSyncMutation({ ...mutation, recordId: 'other' }, null)).toThrow()
    expect(() => resolveSyncMutation(mutation, { revision: 0, lastOperationId: null, record: base })).toThrow()
  })
})
