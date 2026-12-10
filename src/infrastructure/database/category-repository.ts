import type { FinancialCategory } from '../../domain/category'
import { validateCategory } from '../../domain/category'
import { markDeleted } from '../../domain/record'
import { persistLocalMutation } from '../sync/indexeddb-sync-outbox'
import { getDatabase } from './db'

export class IndexedDbCategoryRepository {
  async save(category: FinancialCategory): Promise<void> {
    validateCategory(category)
    const database = await getDatabase()
    const all = await database.getAll('categories')
    const duplicate = all.find(item => item.deleted_at === null && item.kind === category.kind && item.name.trim().toLocaleLowerCase('tr-TR') === category.name.trim().toLocaleLowerCase('tr-TR') && item.id !== category.id)
    if (duplicate) throw new Error('Bu kategoride aynı isim zaten kullanılıyor.')
    await persistLocalMutation('categories', { ...category, name: category.name.trim() })
  }

  async findActive(): Promise<FinancialCategory[]> {
    const database = await getDatabase()
    return (await database.getAll('categories')).filter(item => item.deleted_at === null).sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name, 'tr'))
  }

  async softDelete(id: string, now = new Date()): Promise<void> {
    const database = await getDatabase()
    const category = await database.get('categories', id)
    if (!category || category.deleted_at !== null) return
    await database.put('categories', markDeleted(category, now))
  }
}
