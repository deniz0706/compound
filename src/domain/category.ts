import type { RecordMetadata } from './record'

export type CategoryKind = 'income' | 'expense'

export interface FinancialCategory extends RecordMetadata {
  name: string
  kind: CategoryKind
}

export function validateCategory(category: FinancialCategory): void {
  const name = category.name.trim()
  if (name.length < 2 || name.length > 32) throw new TypeError('Kategori adı 2–32 karakter olmalı.')
  if (category.kind !== 'income' && category.kind !== 'expense') throw new TypeError('Geçersiz kategori türü.')
}
