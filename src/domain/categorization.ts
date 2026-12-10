import type { CategoryKind } from './category'
import type { FinancialTransaction } from './transaction'

export type CategoryRuleMatchType = 'contains' | 'startsWith' | 'equals'

export interface CategoryRule {
  id: string
  pattern: string
  matchType: CategoryRuleMatchType
  kind: CategoryKind
  categoryId: string
  accountId?: string
  amountRange?: { minMinorUnits?: number; maxMinorUnits?: number }
  priority: number
  enabled: boolean
  hitCount: number
}

export interface CategorySuggestion {
  categoryId: string
  confidence: number
  reason: string
}

export interface CategorizationContext {
  kind: CategoryKind
  accountId?: string
  amountMinorUnits?: number
}

function stripNoise(value: string): string {
  return value
    .replace(/\b(?:pos|ref|referans|islem|işlem)\s*(?:no|numarasi|numarası|#|:)?\s*[a-z0-9-]+\b/giu, ' ')
    .replace(/\b(?:terminal|onay|auth|rrn)\s*[:#-]?\s*[a-z0-9-]+\b/giu, ' ')
    .replace(/\b\d{4,}\b/g, ' ')
    .replace(/[*#]+/g, ' ')
    .replace(/\b\d+(?:[.,]\d+)?\b/g, ' ')
}

export function normalizeTitle(title: string): string {
  return stripNoise(title)
    .toLocaleLowerCase('tr-TR')
    .replace(/[ş]/g, 's')
    .replace(/[ç]/g, 'c')
    .replace(/[ğ]/g, 'g')
    .replace(/[ı]/g, 'i')
    .replace(/[ö]/g, 'o')
    .replace(/[ü]/g, 'u')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function validateCategoryRule(rule: CategoryRule): void {
  if (!rule.id.trim() || !normalizeTitle(rule.pattern)) throw new TypeError('Kural kimliği ve aranacak ifade gerekli.')
  if (!['contains', 'startsWith', 'equals'].includes(rule.matchType)) throw new TypeError('Kural eşleşme türü geçersiz.')
  if (rule.kind !== 'income' && rule.kind !== 'expense') throw new TypeError('Kural işlem türü geçersiz.')
  if (!rule.categoryId.trim()) throw new TypeError('Kural kategorisi gerekli.')
  if (rule.accountId !== undefined && !rule.accountId.trim()) throw new TypeError('Kural hesabı geçersiz.')
  if (!Number.isSafeInteger(rule.priority)) throw new RangeError('Kural önceliği tam sayı olmalı.')
  if (!Number.isSafeInteger(rule.hitCount) || rule.hitCount < 0) throw new RangeError('Kural kullanım sayısı geçersiz.')
  if (typeof rule.enabled !== 'boolean') throw new TypeError('Kural etkinlik durumu geçersiz.')
  if (rule.amountRange) {
    const { minMinorUnits, maxMinorUnits } = rule.amountRange
    if (minMinorUnits !== undefined && (!Number.isSafeInteger(minMinorUnits) || minMinorUnits < 0)) throw new RangeError('En düşük kural tutarı geçersiz.')
    if (maxMinorUnits !== undefined && (!Number.isSafeInteger(maxMinorUnits) || maxMinorUnits < 0)) throw new RangeError('En yüksek kural tutarı geçersiz.')
    if (minMinorUnits !== undefined && maxMinorUnits !== undefined && minMinorUnits > maxMinorUnits) throw new RangeError('Kural tutar aralığı ters olamaz.')
  }
}

function matchesRule(rule: CategoryRule, normalizedTitle: string, context: CategorizationContext): boolean {
  if (!rule.enabled || rule.kind !== context.kind) return false
  if (rule.accountId && rule.accountId !== context.accountId) return false
  if (rule.amountRange) {
    if (context.amountMinorUnits === undefined) return false
    if (rule.amountRange.minMinorUnits !== undefined && context.amountMinorUnits < rule.amountRange.minMinorUnits) return false
    if (rule.amountRange.maxMinorUnits !== undefined && context.amountMinorUnits > rule.amountRange.maxMinorUnits) return false
  }
  const pattern = normalizeTitle(rule.pattern)
  if (!pattern) return false
  if (rule.matchType === 'equals') return normalizedTitle === pattern
  if (rule.matchType === 'startsWith') return normalizedTitle.startsWith(pattern)
  return normalizedTitle.includes(pattern)
}

export function matchCategoryRule(
  title: string,
  context: CategorizationContext,
  rules: CategoryRule[]
): CategorySuggestion | null {
  const normalizedTitle = normalizeTitle(title)
  if (!normalizedTitle) return null
  const match = [...rules]
    .filter(rule => matchesRule(rule, normalizedTitle, context))
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))[0]
  return match ? { categoryId: match.categoryId, confidence: 1, reason: 'Kayıtlı kural: ' + match.pattern } : null
}

export interface LearnedCategoryPattern {
  normalizedTitle: string
  kind: CategoryKind
  categoryCounts: Record<string, number>
  accountCounts: Record<string, number>
  amountSamples: number[]
  totalCount: number
}

export function buildCategoryLearningMap(transactions: FinancialTransaction[]): Map<string, LearnedCategoryPattern> {
  const map = new Map<string, LearnedCategoryPattern>()
  for (const transaction of transactions) {
    if (transaction.deleted_at !== null || transaction.kind === 'transfer' || !transaction.categoryId) continue
    const normalizedTitle = normalizeTitle(transaction.title)
    if (!normalizedTitle) continue
    const key = transaction.kind + ':' + normalizedTitle
    let pattern = map.get(key)
    if (!pattern) {
      pattern = { normalizedTitle, kind: transaction.kind, categoryCounts: {}, accountCounts: {}, amountSamples: [], totalCount: 0 }
      map.set(key, pattern)
    }
    pattern.categoryCounts[transaction.categoryId] = (pattern.categoryCounts[transaction.categoryId] ?? 0) + 1
    pattern.accountCounts[transaction.accountId] = (pattern.accountCounts[transaction.accountId] ?? 0) + 1
    pattern.amountSamples.push(transaction.amount.minorUnits)
    pattern.totalCount += 1
  }
  return map
}

export function suggestCategory(
  title: string,
  context: CategorizationContext,
  learningMap: Map<string, LearnedCategoryPattern>,
  minimumSupport = 2,
  minimumShare = 0.6
): CategorySuggestion | null {
  if (!Number.isInteger(minimumSupport) || minimumSupport < 1) throw new RangeError('Minimum support must be a positive integer.')
  if (!Number.isFinite(minimumShare) || minimumShare <= 0 || minimumShare > 1) throw new RangeError('Minimum share must be between 0 and 1.')
  const normalizedTitle = normalizeTitle(title)
  if (!normalizedTitle) return null
  const pattern = learningMap.get(context.kind + ':' + normalizedTitle)
  if (!pattern || pattern.totalCount < minimumSupport) return null
  const ranked = Object.entries(pattern.categoryCounts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  const [categoryId, count] = ranked[0] ?? []
  if (!categoryId) return null
  const confidence = count / pattern.totalCount
  if (confidence < minimumShare) return null
  const accountId = context.accountId
  const accountCount = accountId ? pattern.accountCounts[accountId] ?? 0 : 0
  const amount = pattern.amountSamples.length
    ? Math.round(pattern.amountSamples.reduce((sum, item) => sum + item, 0) / pattern.amountSamples.length)
    : 0
  const amountText = amount ? '; tipik tutar ' + amount + ' kuruş' : ''
  const accountText = accountCount ? '; bu hesapta ' + accountCount + ' kez' : ''
  return {
    categoryId,
    confidence,
    reason: pattern.totalCount + ' benzer işlemde ' + count + ' kez aynı kategori seçildi' + accountText + amountText
  }
}
