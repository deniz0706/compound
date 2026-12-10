import type { RecordMetadata } from './record'

export type CategoryKind = 'income' | 'expense'

export interface FinancialCategory extends RecordMetadata {
  name: string
  kind: CategoryKind
  parentId: string | null
  color: string
  icon: string
  sortOrder: number
  archivedAt: string | null
  isSystem: boolean
}

const SYSTEM_ID_PREFIX = 'c0a00000-0000-4000-8000-'

const systemRows: Array<{ key: string; name: string; kind: CategoryKind; color: string; icon: string }> = [
  { key: '000000000001', name: 'Market', kind: 'expense', color: '#78A88B', icon: 'shopping-basket' },
  { key: '000000000002', name: 'Ulaşım', kind: 'expense', color: '#79A7C8', icon: 'car-front' },
  { key: '000000000003', name: 'Konut', kind: 'expense', color: '#B69AD8', icon: 'house' },
  { key: '000000000004', name: 'Faturalar', kind: 'expense', color: '#D3A66D', icon: 'receipt' },
  { key: '000000000005', name: 'Sağlık', kind: 'expense', color: '#D88787', icon: 'heart-pulse' },
  { key: '000000000006', name: 'Eğitim', kind: 'expense', color: '#7DAFC0', icon: 'graduation-cap' },
  { key: '000000000007', name: 'Yeme içme', kind: 'expense', color: '#D39A72', icon: 'utensils' },
  { key: '000000000008', name: 'Eğlence', kind: 'expense', color: '#B59AD4', icon: 'clapperboard' },
  { key: '000000000009', name: 'Diğer', kind: 'expense', color: '#9299A3', icon: 'shapes' },
  { key: '000000000010', name: 'Maaş', kind: 'income', color: '#70B995', icon: 'wallet' },
  { key: '000000000011', name: 'Serbest gelir', kind: 'income', color: '#79A7C8', icon: 'briefcase-business' },
  { key: '000000000012', name: 'Yatırım getirisi', kind: 'income', color: '#B69AD8', icon: 'chart-no-axes-combined' },
  { key: '000000000013', name: 'Diğer', kind: 'income', color: '#9299A3', icon: 'shapes' }
]

export const SYSTEM_CATEGORIES: ReadonlyArray<Omit<FinancialCategory, keyof RecordMetadata> & { id: string }> =
  systemRows.map(row => ({
    id: SYSTEM_ID_PREFIX + row.key,
    name: row.name,
    kind: row.kind,
    parentId: null,
    color: row.color,
    icon: row.icon,
    sortOrder: Number(row.key),
    archivedAt: null,
    isSystem: true
  }))

export function createSystemCategories(now = new Date()): FinancialCategory[] {
  const timestamp = now.toISOString()
  return SYSTEM_CATEGORIES.map(category => ({
    ...category,
    created_at: timestamp,
    updated_at: timestamp,
    deleted_at: null,
    owner_id: null
  }))
}

export function findCategoryByName(categories: FinancialCategory[], name: string, kind: CategoryKind): FinancialCategory | undefined {
  const normalized = name.trim().toLocaleLowerCase('tr-TR')
  return categories.find(category => category.kind === kind && category.name.trim().toLocaleLowerCase('tr-TR') === normalized && category.deleted_at === null)
}

export function getCategoryDescendantIds(categories: FinancialCategory[], categoryId: string): string[] {
  const descendants = new Set<string>([categoryId])
  let changed = true
  while (changed) {
    changed = false
    for (const category of categories) {
      if (category.parentId && descendants.has(category.parentId) && !descendants.has(category.id)) {
        descendants.add(category.id)
        changed = true
      }
    }
  }
  return [...descendants]
}

export function validateCategory(category: FinancialCategory, categories: FinancialCategory[] = []): void {
  const name = category.name.trim()
  if (name.length < 2 || name.length > 32) throw new TypeError('Kategori adı 2–32 karakter olmalı.')
  if (category.kind !== 'income' && category.kind !== 'expense') throw new TypeError('Geçersiz kategori türü.')
  if (category.parentId !== null && typeof category.parentId !== 'string') throw new TypeError('Üst kategori kimliği geçersiz.')
  if (typeof category.isSystem !== 'boolean') throw new TypeError('Sistem kategorisi işareti geçersiz.')
  if (category.parentId === category.id) throw new TypeError('Kategori kendisinin alt kategorisi olamaz.')
  if (category.parentId) {
    const parent = categories.find(item => item.id === category.parentId && item.deleted_at === null && (category.archivedAt !== null || item.archivedAt === null))
    if (!parent) throw new TypeError('Üst kategori bulunamadı veya arşivlenmiş.')
    if (parent.kind !== category.kind) throw new TypeError('Alt kategori türü üst kategoriyle aynı olmalı.')
    if (getCategoryDescendantIds(categories, category.id).includes(parent.id)) throw new TypeError('Kategori ağacında döngü oluşturulamaz.')
  }
  if (!/^#[0-9A-Fa-f]{6}$/.test(category.color)) throw new TypeError('Kategori rengi geçersiz.')
  if (!category.icon.trim() || category.icon.length > 48) throw new TypeError('Kategori ikonu geçersiz.')
  if (!Number.isSafeInteger(category.sortOrder) || category.sortOrder < 0) throw new RangeError('Kategori sırası geçersiz.')
  if (category.archivedAt !== null && !Number.isFinite(Date.parse(category.archivedAt))) throw new TypeError('Kategori arşiv tarihi geçersiz.')
}

export function renameCategory(category: FinancialCategory, name: string, now = new Date()): FinancialCategory {
  const nextName = name.trim()
  if (nextName.length < 2 || nextName.length > 32) throw new TypeError('Kategori adı 2–32 karakter olmalı.')
  return { ...category, name: nextName, updated_at: now.toISOString() }
}

export function archiveCategory(category: FinancialCategory, now = new Date()): FinancialCategory {
  if (category.isSystem) throw new TypeError('Hazır sistem kategorileri arşivlenemez.')
  const timestamp = now.toISOString()
  return { ...category, archivedAt: timestamp, updated_at: timestamp }
}

export function mergeCategoryReferences<T extends { categoryId: string | null }>(records: T[], sourceId: string, targetId: string): T[] {
  if (sourceId === targetId) throw new TypeError('Bir kategori kendisiyle birleştirilemez.')
  return records.map(record => record.categoryId === sourceId ? { ...record, categoryId: targetId } : record)
}
