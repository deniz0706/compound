import 'fake-indexeddb/auto'
import { afterAll, describe, expect, it } from 'vitest'
import { newRecordMetadata } from '../../domain/record'
import type { FinancialCategory } from '../../domain/category'
import { closeDatabaseForTests } from './db'
import { IndexedDbCategoryRepository } from './category-repository'

const category: FinancialCategory = { ...newRecordMetadata(), name: 'Evcil hayvan', kind: 'expense' }
afterAll(async () => closeDatabaseForTests())

describe('IndexedDbCategoryRepository', () => {
  it('saves and lists custom categories', async () => {
    const repository = new IndexedDbCategoryRepository()
    await repository.save(category)
    expect(await repository.findActive()).toContainEqual(category)
  })
  it('rejects duplicate names within the same kind', async () => {
    const repository = new IndexedDbCategoryRepository()
    await expect(repository.save({ ...newRecordMetadata(), name: ' evcil HAYVAN ', kind: 'expense' })).rejects.toThrow('aynı isim')
  })
  it('allows the same name for income and expense', async () => {
    const repository = new IndexedDbCategoryRepository()
    const income = { ...newRecordMetadata(), name: 'Diğer', kind: 'income' as const }
    await repository.save(income)
    expect(await repository.findActive()).toContainEqual(income)
  })
})
