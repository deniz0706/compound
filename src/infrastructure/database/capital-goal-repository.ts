import type { FinancialAccount } from '../../domain/account'
import type { CapitalGoal } from '../../domain/capital-goal'
import { validateCapitalGoal } from '../../domain/capital-goal'
import { markDeleted } from '../../domain/record'
import { persistLocalMutation } from '../sync/indexeddb-sync-outbox'
import { getDatabase } from './db'

export class IndexedDbCapitalGoalRepository {
  async save(goal: CapitalGoal, accounts: FinancialAccount[]): Promise<void> {
    validateCapitalGoal(goal, accounts)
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
    const goal = await database.get('capitalGoals', id)
    if (!goal || goal.deleted_at !== null) return
    await database.put('capitalGoals', markDeleted(goal, now))
  }
}
