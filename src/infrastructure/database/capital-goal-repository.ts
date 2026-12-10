import type { FinancialAccount } from '../../domain/account'
import type { CapitalGoal } from '../../domain/capital-goal'
import { validateCapitalGoal } from '../../domain/capital-goal'
import { markDeleted } from '../../domain/record'
import { createSyncOutboxEntry, persistLocalMutation } from '../sync/indexeddb-sync-outbox'
import { getDatabase } from './db'

export class IndexedDbCapitalGoalRepository {
  async save(goal: CapitalGoal, accounts: FinancialAccount[]): Promise<void> {
    validateCapitalGoal(goal, accounts)
    const linkedAccount = accounts.find(item => item.id === goal.accountId)
    if (!linkedAccount || linkedAccount.archivedAt != null) throw new TypeError('Arşivlenmiş hesap yeni hedefe bağlanamaz.')
    const database = await getDatabase()
    const existing = await database.getAll('capitalGoals')
    const duplicateAccount = existing.find(item => item.deleted_at === null && item.accountId === goal.accountId && item.id !== goal.id)
    if (duplicateAccount) throw new Error('Bu hesap başka bir sermaye hedefine bağlı.')
    await persistLocalMutation('capitalGoals', goal)
  }

  async findActive(): Promise<CapitalGoal[]> {
    const database = await getDatabase()
    return (await database.getAll('capitalGoals')).filter(goal => goal.deleted_at === null)
  }

  async softDelete(id: string, now = new Date()): Promise<void> {
    const database = await getDatabase()
    const tx = database.transaction(['capitalGoals', 'syncOutbox'], 'readwrite')
    const store = tx.objectStore('capitalGoals')
    const goal = await store.get(id)
    if (!goal || goal.deleted_at !== null) { await tx.done; return }
    const deleted = markDeleted(goal, now)
    await store.put(deleted)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('capitalGoals', deleted, goal, now))
    await tx.done
  }
}
