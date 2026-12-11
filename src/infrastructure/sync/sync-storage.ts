import type { RecordMetadata } from '../../domain/record'
import type { SyncConflict } from '../../domain/sync'

export const SYNCABLE_STORES = [
  'accounts',
  'transactions',
  'budgets',
  'categories',
  'obligations',
  'debts',
  'allocationRules',
  'capitalGoals',
  'recurringTransactions',
  'exchangeRates',
  'assetHoldings',
  'assetValuations',
  'cardStatements'
] as const

export type SyncableStore = typeof SYNCABLE_STORES[number]

export interface SyncOutboxEntry {
  operationId: string
  recordType: SyncableStore
  recordId: string
  baseUpdatedAt: string | null
  record: RecordMetadata
  createdAt: string
  attempts: number
  lastAttemptAt: string | null
  lastError: string | null
}

export interface SyncConflictEntry {
  conflictId: string
  recordType: string
  recordId: string
  baseUpdatedAt: string | null
  local: RecordMetadata
  remote: RecordMetadata | null
  detectedAt: string
}

export interface SyncOutboxRepository {
  listPending(): Promise<SyncOutboxEntry[]>
  recordAttempt(operationId: string, attemptedAt?: Date, error?: string | null): Promise<void>
  acknowledge(operationId: string): Promise<void>
  saveConflict(conflict: SyncConflict): Promise<void>
  listConflicts(): Promise<SyncConflictEntry[]>
  removeConflict(conflictId: string): Promise<void>
}
