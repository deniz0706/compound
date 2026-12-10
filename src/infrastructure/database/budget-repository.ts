import type { CategoryBudget } from '../../domain/budget'
import { validateBudget } from '../../domain/budget'
import { markDeleted } from '../../domain/record'
import { persistLocalMutation } from '../sync/indexeddb-sync-outbox'
import { getDatabase } from './db'

export class IndexedDbBudgetRepository {
  async save(budget: CategoryBudget): Promise<void> {
    validateBudget(budget)
    const database = await getDatabase()
    await persistLocalMutation('budgets', budget)
  }

  async findActive(): Promise<CategoryBudget[]> {
    const database = await getDatabase()
    return (await database.getAll('budgets'))
      .filter(budget => budget.deleted_at === null)
      .sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.categoryId.localeCompare(b.categoryId, 'tr'))
  }

  async softDelete(id: string, now = new Date()): Promise<void> {
    const database = await getDatabase()
    const budget = await database.get('budgets', id)
    if (!budget || budget.deleted_at !== null) return
    await database.put('budgets', markDeleted(budget, now))
  }
}
