import type { RecordMetadata } from '../../domain/record'
import type { SyncConflict } from '../../domain/sync'
import { getDatabase } from '../database/db'
import type { SyncableStore, SyncOutboxEntry, SyncConflictEntry, SyncOutboxRepository } from './sync-storage'

/**
 * Atomically stores a standalone local financial record and its pending sync operation.
 * Multi-store repositories use createSyncOutboxEntry inside their existing transaction.
 */
export function createSyncOutboxEntry<T extends RecordMetadata>(
  storeName: SyncableStore,
  record: T,
  previous: T | undefined,
  now = new Date()
): SyncOutboxEntry {
  return {
    operationId: crypto.randomUUID(),
    recordType: storeName,
    recordId: record.id,
    baseUpdatedAt: previous?.updated_at ?? null,
    record,
    createdAt: now.toISOString(),
    attempts: 0,
    lastAttemptAt: null,
    lastError: null
  }
}

export function orderPendingMutations(entries: SyncOutboxEntry[]): SyncOutboxEntry[] {
  const remaining = [...entries]
  const ordered: SyncOutboxEntry[] = []
  while (remaining.length > 0) {
    const candidates = remaining.filter(entry => !remaining.some(other =>
      other.recordType === entry.recordType &&
      other.recordId === entry.recordId &&
      other.operationId !== entry.operationId &&
      other.record.updated_at === entry.baseUpdatedAt
    ))
    const pool = candidates.length > 0 ? candidates : remaining
    pool.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.operationId.localeCompare(b.operationId))
    const next = pool[0]
    ordered.push(next)
    remaining.splice(remaining.findIndex(entry => entry.operationId === next.operationId), 1)
  }
  return ordered
}

export async function persistLocalMutation<T extends RecordMetadata>(
  storeName: SyncableStore,
  record: T,
  now = new Date()
): Promise<SyncOutboxEntry> {
  if (!record.id || !Number.isFinite(Date.parse(record.updated_at))) {
    throw new TypeError('A valid record ID and updated_at timestamp are required.')
  }
  const database = await getDatabase()
  const tx = database.transaction([storeName, 'syncOutbox'] as ('accounts' | 'transactions' | 'budgets' | 'categories' | 'obligations' | 'allocationRules' | 'capitalGoals' | 'recurringTransactions' | 'exchangeRates' | 'cardStatements' | 'debts' | 'assetHoldings' | 'assetValuations' | 'syncOutbox')[], 'readwrite')
  const records = tx.objectStore(storeName)
  const done = tx.done
  try {
    const previous = await records.get(record.id) as T | undefined
    const entry = createSyncOutboxEntry(storeName, record, previous, now)
    await records.put(record as never)
    await tx.objectStore('syncOutbox').add(entry)
    await done
    return entry
  } catch (cause) {
    await done.catch(() => undefined)
    throw cause
  }
}

export class IndexedDbSyncOutboxRepository implements SyncOutboxRepository {
  async listPending(): Promise<SyncOutboxEntry[]> {
    const database = await getDatabase()
    return orderPendingMutations(await database.getAll('syncOutbox'))
  }

  async recordAttempt(operationId: string, attemptedAt = new Date(), error: string | null = null): Promise<void> {
    const database = await getDatabase()
    const tx = database.transaction('syncOutbox', 'readwrite')
    const store = tx.objectStore('syncOutbox')
    const entry = await store.get(operationId)
    if (!entry) {
      await tx.done
      return
    }
    await store.put({
      ...entry,
      attempts: entry.attempts + 1,
      lastAttemptAt: attemptedAt.toISOString(),
      lastError: error
    })
    await tx.done
  }

  async acknowledge(operationId: string): Promise<void> {
    const database = await getDatabase()
    await database.delete('syncOutbox', operationId)
  }

  async saveConflict(conflict: SyncConflict): Promise<void> {
    const database = await getDatabase()
    const entry: SyncConflictEntry = {
      conflictId: crypto.randomUUID(),
      recordType: conflict.recordType,
      recordId: conflict.recordId,
      baseUpdatedAt: conflict.baseUpdatedAt,
      local: conflict.local,
      remote: conflict.remote,
      detectedAt: conflict.detectedAt
    }
    await database.add('syncConflicts', entry)
  }

  async listConflicts(): Promise<SyncConflictEntry[]> {
    const database = await getDatabase()
    return (await database.getAll('syncConflicts')).sort((a, b) =>
      a.detectedAt.localeCompare(b.detectedAt) || a.conflictId.localeCompare(b.conflictId)
    )
  }

  async removeConflict(conflictId: string): Promise<void> {
    const database = await getDatabase()
    await database.delete('syncConflicts', conflictId)
  }
}
