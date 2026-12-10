import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { newRecordMetadata } from '../../domain/record'
import type { FinancialCategory } from '../../domain/category'
import { createSystemCategories } from '../../domain/category'
import { closeDatabaseForTests, getDatabase } from './db'
import { IndexedDbCategoryRepository } from './category-repository'

const system = createSystemCategories()
const category: FinancialCategory = {
  ...newRecordMetadata(), name: 'Evcil hayvan', kind: 'expense', parentId: system[0].id,
  color: '#123456', icon: 'paw-print', sortOrder: 50, archivedAt: null, isSystem: false
}
afterAll(async () => closeDatabaseForTests())

beforeEach(async () => {
  await closeDatabaseForTests()
  const db = await getDatabase()
  const tx = db.transaction(['categories', 'transactions', 'budgets', 'recurringTransactions', 'syncOutbox'], 'readwrite')
  await tx.objectStore('categories').clear()
  await tx.objectStore('transactions').clear()
  await tx.objectStore('budgets').clear()
  await tx.objectStore('recurringTransactions').clear()
  await tx.objectStore('syncOutbox').clear()
  await tx.done
  for (const item of system) await db.put('categories', item)
})

describe('IndexedDbCategoryRepository', () => {
  it('saves and lists full category entities alongside stable system categories', async () => {
    const repository = new IndexedDbCategoryRepository()
    await repository.save(category)
    expect(await repository.findActive()).toContainEqual(category)
    expect((await repository.findActive()).some(item => item.id === system[0].id && item.isSystem)).toBe(true)
  })

  it('rejects duplicate active names within the same kind', async () => {
    const repository = new IndexedDbCategoryRepository()
    await repository.save(category)
    await expect(repository.save({ ...newRecordMetadata(), ...category, id: 'duplicate', name: ' evcil HAYVAN ' })).rejects.toThrow('aynı isim')
  })

  it('allows the same name for income and expense', async () => {
    const repository = new IndexedDbCategoryRepository()
    const income: FinancialCategory = { ...newRecordMetadata(), name: 'Evcil hayvan', kind: 'income', parentId: null, color: '#9299A3', icon: 'shapes', sortOrder: 90, archivedAt: null, isSystem: false }
    await repository.save(income)
    expect(await repository.findActive()).toContainEqual(income)
  })

  it('renames a category without changing its ID', async () => {
    const repository = new IndexedDbCategoryRepository()
    await repository.save(category)
    await repository.rename(category.id, 'Veteriner')
    expect((await repository.findActive()).find(item => item.id === category.id)?.name).toBe('Veteriner')
  })

  it('archives a category and prevents archiving a parent with active children', async () => {
    const repository = new IndexedDbCategoryRepository()
    await repository.save(category)
    await expect(repository.archive(system[0].id)).rejects.toThrow('alt kategorileri')
    await repository.archive(category.id)
    expect((await repository.findActive()).some(item => item.id === category.id)).toBe(false)
    expect((await repository.findAll()).some(item => item.id === category.id && item.archivedAt !== null)).toBe(true)
  })

  it('merges transaction, budget and recurring references atomically', async () => {
    const repository = new IndexedDbCategoryRepository()
    const db = await getDatabase()
    const target = system[0]
    await repository.save(category)
    const metadata = newRecordMetadata()
    await db.put('transactions', { ...metadata, kind: 'expense', amount: { minorUnits: 100, currency: 'TRY' }, title: 'Mama', categoryId: category.id, splits: [{ categoryId: category.id, amountMinorUnits: 60 }, { categoryId: target.id, amountMinorUnits: 40 }], accountId: 'a', destinationAccountId: null, occurredAt: '2026-12-10T10:00:00.000Z', note: null })
    await db.put('budgets', { ...newRecordMetadata(), categoryId: category.id, amount: { minorUnits: 1000, currency: 'TRY' }, period: 'monthly', startsOn: '2026-12-01' })
    await db.put('recurringTransactions', { ...newRecordMetadata(), title: 'Mama', kind: 'expense', amount: { minorUnits: 100, currency: 'TRY' }, accountId: 'a', categoryId: category.id, frequency: 'monthly', interval: 1, nextDueOn: '2026-12-20', anchorDay: 20, anchorMonth: 12, endDate: null, status: 'active', note: null })
    await repository.merge(category.id, target.id)
    expect((await db.get('transactions', metadata.id))?.categoryId).toBe(target.id)
    expect((await db.get('transactions', metadata.id))?.splits?.every(split => split.categoryId === target.id)).toBe(true)
    expect((await db.getAll('budgets'))[0].categoryId).toBe(target.id)
    expect((await db.getAll('recurringTransactions'))[0].categoryId).toBe(target.id)
    expect((await repository.findAll()).find(item => item.id === category.id)?.archivedAt).not.toBeNull()
  })
  it('does not create duplicate monthly budgets when merging categories', async () => {
    const repository = new IndexedDbCategoryRepository()
    const db = await getDatabase()
    const target = system[0]
    await repository.save(category)
    const sourceBudget = { ...newRecordMetadata(), categoryId: category.id, amount: { minorUnits: 1000, currency: 'TRY' as const }, period: 'monthly' as const, startsOn: '2026-12-01' }
    const targetBudget = { ...newRecordMetadata(), categoryId: target.id, amount: { minorUnits: 2000, currency: 'TRY' as const }, period: 'monthly' as const, startsOn: '2026-12-01' }
    await db.put('budgets', sourceBudget)
    await db.put('budgets', targetBudget)
    await expect(repository.merge(category.id, target.id)).rejects.toThrow('aynı aya ait iki bütçe')
    expect((await db.get('budgets', sourceBudget.id))?.categoryId).toBe(category.id)
    expect(await db.getAll('transactions')).toHaveLength(0)
    expect((await repository.findAll()).find(item => item.id === category.id)?.archivedAt).toBeNull()
  })

})
