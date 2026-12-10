import type { FinancialCategory } from '../../domain/category'
import { archiveCategory, renameCategory, validateCategory } from '../../domain/category'
import { createSyncOutboxEntry } from '../sync/indexeddb-sync-outbox'
import { getDatabase } from './db'

export class IndexedDbCategoryRepository {
  async save(category: FinancialCategory): Promise<void> {
    const database = await getDatabase()
    const tx = database.transaction(['categories', 'syncOutbox'], 'readwrite')
    const store = tx.objectStore('categories')
    const all = await store.getAll()
    validateCategory(category, all)
    const duplicate = all.find(item =>
      item.deleted_at === null && item.archivedAt === null &&
      item.kind === category.kind &&
      item.name.trim().toLocaleLowerCase('tr-TR') === category.name.trim().toLocaleLowerCase('tr-TR') &&
      item.id !== category.id
    )
    if (duplicate) {
      throw new Error('Bu kategoride aynı isim zaten kullanılıyor.')
    }
    const previous = all.find(item => item.id === category.id)
    const normalized = { ...category, name: category.name.trim() }
    await store.put(normalized)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('categories', normalized, previous))
    await tx.done
  }

  async findActive(): Promise<FinancialCategory[]> {
    const database = await getDatabase()
    return (await database.getAll('categories'))
      .filter(item => item.deleted_at === null && item.archivedAt === null)
      .sort((a, b) => a.kind.localeCompare(b.kind) || a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'tr'))
  }

  async findAll(): Promise<FinancialCategory[]> {
    const database = await getDatabase()
    return (await database.getAll('categories'))
      .filter(item => item.deleted_at === null)
      .sort((a, b) => a.kind.localeCompare(b.kind) || a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'tr'))
  }

  async rename(id: string, name: string, now = new Date()): Promise<void> {
    const database = await getDatabase()
    const tx = database.transaction(['categories', 'syncOutbox'], 'readwrite')
    const store = tx.objectStore('categories')
    const all = await store.getAll()
    const category = all.find(item => item.id === id && item.deleted_at === null)
    if (!category) throw new TypeError('Kategori bulunamadı.')
    const updated = renameCategory(category, name, now)
    validateCategory(updated, all)
    if (all.some(item => item.id !== id && item.deleted_at === null && item.archivedAt === null && item.kind === updated.kind && item.name.trim().toLocaleLowerCase('tr-TR') === updated.name.toLocaleLowerCase('tr-TR'))) {
      throw new TypeError('Bu kategoride aynı isim zaten kullanılıyor.')
    }
    await store.put(updated)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('categories', updated, category, now))
    await tx.done
  }

  async archive(id: string, now = new Date()): Promise<void> {
    const database = await getDatabase()
    const tx = database.transaction(['categories', 'syncOutbox'], 'readwrite')
    const store = tx.objectStore('categories')
    const all = await store.getAll()
    const category = all.find(item => item.id === id && item.deleted_at === null && item.archivedAt === null)
    if (!category) { await tx.done; return }
    if (all.some(item => item.parentId === id && item.deleted_at === null && item.archivedAt === null)) {
      throw new TypeError('Önce aktif alt kategorileri taşı veya arşivle.')
    }
    const archived = archiveCategory(category, now)
    await store.put(archived)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('categories', archived, category, now))
    await tx.done
  }

  async merge(sourceId: string, targetId: string, now = new Date()): Promise<void> {
    if (sourceId === targetId) throw new TypeError('Bir kategori kendisiyle birleştirilemez.')
    const database = await getDatabase()
    const tx = database.transaction(['categories', 'transactions', 'budgets', 'recurringTransactions', 'syncOutbox'], 'readwrite')
    const categories = tx.objectStore('categories')
    const all = await categories.getAll()
    const source = all.find(item => item.id === sourceId && item.deleted_at === null && item.archivedAt === null)
    const target = all.find(item => item.id === targetId && item.deleted_at === null && item.archivedAt === null)
    if (!source || !target) throw new TypeError('Birleştirilecek kategoriler aktif olmalı.')
    if (source.isSystem) throw new TypeError('Hazır sistem kategorisi kaynak olarak birleştirilemez.')
    if (source.kind !== target.kind) throw new TypeError('Farklı türdeki kategoriler birleştirilemez.')
    if (all.some(item => item.parentId === sourceId && item.deleted_at === null && item.archivedAt === null)) throw new TypeError('Önce alt kategorileri taşı veya birleştir.')
    const sourceBudgets = (await tx.objectStore('budgets').getAll()).filter(item => item.categoryId === sourceId && item.deleted_at === null)
    const targetBudgets = (await tx.objectStore('budgets').getAll()).filter(item => item.categoryId === targetId && item.deleted_at === null)
    if (sourceBudgets.some(sourceBudget => targetBudgets.some(targetBudget =>
      sourceBudget.startsOn.slice(0, 7) === targetBudget.startsOn.slice(0, 7)
    ))) throw new TypeError('Kategorilerde aynı aya ait iki bütçe var. Önce bütçeleri birleştir veya birini kaldır.')

    const timestamp = now.toISOString()
    const outbox = tx.objectStore('syncOutbox')
    for (const storeName of ['transactions', 'budgets', 'recurringTransactions'] as const) {
      const store = tx.objectStore(storeName)
      const records = await store.getAll()
      for (const record of records) {
        const hasPrimaryReference = record.categoryId === sourceId
        const transactionRecord = record as import('../../domain/transaction').FinancialTransaction
        const hasSplitReference = storeName === 'transactions' && Boolean(transactionRecord.splits?.some(split => split.categoryId === sourceId))
        if (!hasPrimaryReference && !hasSplitReference) continue
        const updated = {
          ...record,
          ...(hasPrimaryReference ? { categoryId: targetId } : {}),
          ...(hasSplitReference ? { splits: transactionRecord.splits?.map(split => split.categoryId === sourceId ? { ...split, categoryId: targetId } : split) } : {}),
          updated_at: timestamp
        }
        await store.put(updated)
        await outbox.add(createSyncOutboxEntry(storeName, updated, record, now))
      }
    }
    const archived = { ...source, archivedAt: timestamp, updated_at: timestamp }
    await categories.put(archived)
    await outbox.add(createSyncOutboxEntry('categories', archived, source, now))
    await tx.done
  }

  async softDelete(id: string, now = new Date()): Promise<void> {
    await this.archive(id, now)
  }
}
