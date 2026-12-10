import type { CategoryBudget } from '../../domain/budget'
import { validateBudget } from '../../domain/budget'
import { markDeleted } from '../../domain/record'
import { createSyncOutboxEntry } from '../sync/indexeddb-sync-outbox'
import { getDatabase } from './db'

export class IndexedDbBudgetRepository {
  async save(budget: CategoryBudget): Promise<void> {
    validateBudget(budget)
    const database = await getDatabase()
    const tx = database.transaction(['budgets', 'categories', 'syncOutbox'], 'readwrite')
    const category = await tx.objectStore('categories').get(budget.categoryId)
    if (!category || category.deleted_at !== null || category.kind !== 'expense') {
      throw new TypeError('Bütçe kategorisi bulunamadı veya gider kategorisi değil.')
    }
    const store = tx.objectStore('budgets')
    const previous = await store.get(budget.id)
    await store.put(budget)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('budgets', budget, previous))
    await tx.done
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
