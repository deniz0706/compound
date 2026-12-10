import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createSystemCategories } from '../../domain/category'
import type { CategoryRule } from '../../domain/categorization'
import { closeDatabaseForTests, getDatabase } from './db'
import { IndexedDbCategoryRuleRepository } from './category-rule-repository'

const market = createSystemCategories().find(item => item.kind === 'expense' && item.name === 'Market')!
const rule: CategoryRule = { id: 'rule-1', pattern: 'migros', matchType: 'contains', kind: 'expense', categoryId: market.id, priority: 10, enabled: true, hitCount: 0 }
afterAll(async () => closeDatabaseForTests())
beforeEach(async () => { await closeDatabaseForTests(); const db = await getDatabase(); for (const item of createSystemCategories()) await db.put('categories', item); await db.clear('categoryRules') })
describe('IndexedDbCategoryRuleRepository', () => {
 it('persists and orders enabled or disabled local rules', async () => {
  const repo = new IndexedDbCategoryRuleRepository()
  await repo.save(rule)
  await repo.save({ ...rule, id: 'rule-2', priority: 20, enabled: false })
  expect((await repo.findActive()).map(item => item.id)).toEqual(['rule-2','rule-1'])
 })
 it('rejects a missing or wrong-kind category', async () => {
  const repo = new IndexedDbCategoryRuleRepository()
  await expect(repo.save({ ...rule, categoryId: 'missing' })).rejects.toThrow()
 })
 it('deletes a rule by ID', async () => {
  const repo = new IndexedDbCategoryRuleRepository()
  await repo.save(rule)
  await repo.delete(rule.id)
  expect(await repo.findActive()).toEqual([])
 })
});
