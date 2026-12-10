import type { CategoryBudget } from '../../domain/budget'
import { validateBudget } from '../../domain/budget'
import { markDeleted } from '../../domain/record'
import { createSyncOutboxEntry, persistLocalMutation } from '../sync/indexeddb-sync-outbox'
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
    const tx = database.transaction(['budgets', 'syncOutbox'], 'readwrite')
    const store = tx.objectStore('budgets')
    const budget = await store.get(id)
    if (!budget || budget.deleted_at !== null) { await tx.done; return }
    const deleted = markDeleted(budget, now)
    await store.put(deleted)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('budgets', deleted, budget, now))
    await tx.done
  }
}
