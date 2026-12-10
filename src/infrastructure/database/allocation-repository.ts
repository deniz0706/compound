import type { AllocationRule } from '../../domain/allocation'
import { validateAllocationRule } from '../../domain/allocation'
import { markDeleted } from '../../domain/record'
import { persistLocalMutation } from '../sync/indexeddb-sync-outbox'
import { getDatabase } from './db'

export class IndexedDbAllocationRepository {
  async save(rule: AllocationRule): Promise<void> {
    validateAllocationRule(rule)
    const database = await getDatabase()
    await persistLocalMutation('allocationRules', rule)
  }

  async findActive(): Promise<AllocationRule[]> {
    const database = await getDatabase()
    return (await database.getAll('allocationRules')).filter(rule => rule.deleted_at === null)
  }

  async softDelete(id: string, now = new Date()): Promise<void> {
    const database = await getDatabase()
    const rule = await database.get('allocationRules', id)
    if (!rule || rule.deleted_at !== null) return
    await database.put('allocationRules', markDeleted(rule, now))
  }
}
