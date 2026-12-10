import type { RecordMetadata } from './record'

/**
 * A local mutation remembers the exact remote version it was based on.
 * This is deliberately separate from financial records and is safe to persist
 * in an infrastructure outbox later.
 */
export interface PendingSyncMutation<T extends RecordMetadata = RecordMetadata> {
  operationId: string
  recordType: string
  recordId: string
  baseUpdatedAt: string | null
  record: T
  createdAt: string
}

export interface RemoteSyncSnapshot<T extends RecordMetadata = RecordMetadata> {
  revision: number
  lastOperationId: string | null
  record: T
}

export interface SyncConflict<T extends RecordMetadata = RecordMetadata> {
  recordType: string
  recordId: string
  baseUpdatedAt: string | null
  local: T
  remote: T | null
  detectedAt: string
}

export type SyncResolution<T extends RecordMetadata = RecordMetadata> =
  | { kind: 'push'; mutation: PendingSyncMutation<T> }
  | { kind: 'already-applied'; revision: number }
  | { kind: 'conflict'; conflict: SyncConflict<T> }

/**
 * Never silently chooses a winner. A mutation is pushable only when the
 * server still has the exact version that the local edit was based on.
 */
export function resolveSyncMutation<T extends RecordMetadata>(
  mutation: PendingSyncMutation<T>,
  remote: RemoteSyncSnapshot<T> | null,
  detectedAt = new Date()
): SyncResolution<T> {
  if (!mutation.operationId.trim() || !mutation.recordType.trim() || !mutation.recordId.trim()) {
    throw new TypeError('Sync mutation identity is required.')
  }
  if (mutation.record.id !== mutation.recordId) throw new TypeError('Sync mutation record ID does not match its envelope.')
  if (!Number.isSafeInteger(Date.parse(mutation.createdAt))) throw new TypeError('Sync mutation creation timestamp is invalid.')
  if (mutation.baseUpdatedAt !== null && !Number.isFinite(Date.parse(mutation.baseUpdatedAt))) {
    throw new TypeError('Sync mutation base timestamp is invalid.')
  }
  if (!remote) {
    return mutation.baseUpdatedAt === null
      ? { kind: 'push', mutation }
      : {
          kind: 'conflict',
          conflict: {
            recordType: mutation.recordType,
            recordId: mutation.recordId,
            baseUpdatedAt: mutation.baseUpdatedAt,
            local: mutation.record,
            remote: null,
            detectedAt: detectedAt.toISOString()
          }
        }
  }
  if (!Number.isSafeInteger(remote.revision) || remote.revision < 1) throw new RangeError('Remote revision must be a positive safe integer.')
  if (remote.record.id !== mutation.recordId) throw new TypeError('Remote snapshot record ID does not match the mutation.')
  if (remote.lastOperationId === mutation.operationId && remote.record.updated_at === mutation.record.updated_at) {
    return { kind: 'already-applied', revision: remote.revision }
  }
  if (mutation.baseUpdatedAt !== null && remote.record.updated_at === mutation.baseUpdatedAt) {
    return { kind: 'push', mutation }
  }
  return {
    kind: 'conflict',
    conflict: {
      recordType: mutation.recordType,
      recordId: mutation.recordId,
      baseUpdatedAt: mutation.baseUpdatedAt,
      local: mutation.record,
      remote: remote.record,
      detectedAt: detectedAt.toISOString()
    }
  }
}
