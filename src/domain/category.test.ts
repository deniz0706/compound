import { describe, expect, it } from 'vitest'
import { archiveCategory, createSystemCategories, getCategoryDescendantIds, mergeCategoryReferences, renameCategory, validateCategory, type FinancialCategory } from './category'
import { newRecordMetadata } from './record'

const categories = createSystemCategories(new Date('2026-12-10T00:00:00.000Z'))
const custom: FinancialCategory = {
  ...newRecordMetadata(),
  name: 'Evcil hayvan',
  kind: 'expense',
  parentId: categories[0].id,
  color: '#123456',
  icon: 'paw-print',
  sortOrder: 50,
  archivedAt: null,
  isSystem: false
}

describe('category domain', () => {
  it('seeds stable IDs and full metadata for built-in categories', () => {
    expect(createSystemCategories()[0].id).toBe(categories[0].id)
    expect(categories).toHaveLength(13)
    expect(categories.every(item => item.isSystem && item.parentId === null && item.archivedAt === null)).toBe(true)
  })

  it('validates a child category against its parent', () => {
    expect(() => validateCategory(custom, [...categories, custom])).not.toThrow()
    expect(() => validateCategory({ ...custom, parentId: categories[9].id }, categories)).toThrow('aynı olmalı')
  })

  it('returns all descendants for aggregate budgets', () => {
    const child = { ...custom, id: 'child', parentId: custom.id, name: 'Kedi' }
    expect(getCategoryDescendantIds([...categories, custom, child], categories[0].id)).toContain('child')
  })

  it('renames and archives custom categories without destroying identity', () => {
    expect(renameCategory(custom, 'Veteriner').id).toBe(custom.id)
    expect(renameCategory(custom, ' Veteriner ').name).toBe('Veteriner')
    expect(archiveCategory(custom).archivedAt).not.toBeNull()
    expect(() => archiveCategory(categories[0])).toThrow('sistem')
  })

  it('merges references by stable category ID', () => {
    const rows = [{ categoryId: custom.id }, { categoryId: null }]
    expect(mergeCategoryReferences(rows, custom.id, categories[0].id)).toEqual([
      { categoryId: categories[0].id }, { categoryId: null }
    ])
    expect(() => mergeCategoryReferences(rows, custom.id, custom.id)).toThrow()
  })
})
