import type { CategoryRule } from '../../domain/categorization'
import { validateCategoryRule } from '../../domain/categorization'
import { getDatabase } from './db'

export class IndexedDbCategoryRuleRepository {
  async findActive(): Promise<CategoryRule[]> {
    const db = await getDatabase()
    return (await db.getAll('categoryRules')).sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))
  }

  async save(rule: CategoryRule): Promise<void> {
    validateCategoryRule(rule)
    const db = await getDatabase()
    const tx = db.transaction(['categories', 'categoryRules'], 'readwrite')
    const category = await tx.objectStore('categories').get(rule.categoryId)
    if (!category || category.deleted_at !== null || category.kind !== rule.kind || category.archivedAt !== null) {
      throw new TypeError('Kural kategorisi etkin değil veya işlem türüyle eşleşmiyor.')
    }
    await tx.objectStore('categoryRules').put(rule)
    await tx.done
  }

  async delete(id: string): Promise<void> {
    const db = await getDatabase()
    await db.delete('categoryRules', id)
  }
}
