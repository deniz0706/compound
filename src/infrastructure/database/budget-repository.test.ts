import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { newRecordMetadata } from '../../domain/record'
import type { CategoryBudget } from '../../domain/budget'
import { createSystemCategories } from '../../domain/category'
import { getDatabase } from './db'
import { closeDatabaseForTests } from './db'
import { IndexedDbBudgetRepository } from './budget-repository'

const budget: CategoryBudget = {
  ...newRecordMetadata(new Date('2026-12-01T00:00:00.000Z')),
  id: 'f12f4c9e-6e70-4f72-99bb-123456789abc',
  categoryId: createSystemCategories().find(item => item.name === 'Market' && item.kind === 'expense')!.id,
  amount: { minorUnits: 150000, currency: 'TRY' },
  period: 'monthly',
  startsOn: '2026-12-01'
}

afterAll(async () => closeDatabaseForTests())

beforeEach(async () => {
  await closeDatabaseForTests()
  const db = await getDatabase()
  const tx = db.transaction(['categories', 'budgets', 'syncOutbox'], 'readwrite')
  await tx.objectStore('categories').clear()
  await tx.objectStore('budgets').clear()
  await tx.objectStore('syncOutbox').clear()
  await tx.done
  for (const category of createSystemCategories()) await db.put('categories', category)
})

describe('IndexedDbBudgetRepository', () => {
  it('persists and lists active budgets', async () => {
    const repository = new IndexedDbBudgetRepository()
    await repository.save(budget)
    expect(await repository.findActive()).toContainEqual(budget)
  })

  it('rejects a category name instead of a stable category ID', async () => {
    const repository = new IndexedDbBudgetRepository()
    await expect(repository.save({ ...budget, id: 'invalid-category-budget', categoryId: 'Market' })).rejects.toThrow('kategorisi')
  })

  it('soft deletes a budget without removing its record', async () => {
    const repository = new IndexedDbBudgetRepository()
    await repository.softDelete(budget.id, new Date('2026-12-02T00:00:00.000Z'))
    expect(await repository.findActive()).toHaveLength(0)
  })
})
