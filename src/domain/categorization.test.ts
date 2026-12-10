import { describe, expect, it } from 'vitest'
import { buildCategoryLearningMap, matchCategoryRule, normalizeTitle, suggestCategory, validateCategoryRule, type CategoryRule } from './categorization'
import { createMoney } from './money'
import type { FinancialTransaction } from './transaction'

function tx(id: string, title: string, categoryId: string | null, accountId = 'a1'): FinancialTransaction {
  return {
    id, created_at: '', updated_at: '', deleted_at: null, owner_id: null,
    kind: 'expense', amount: createMoney(12500, 'TRY'), title, categoryId,
    accountId, destinationAccountId: null, occurredAt: '2026-12-01T09:00:00.000Z', note: null
  }
}
const rule: CategoryRule = { id: 'r1', pattern: 'migros', matchType: 'contains', kind: 'expense', categoryId: 'market', priority: 10, enabled: true, hitCount: 0 }

describe('transaction categorization', () => {
  it('validates bounded deterministic rules without accepting regular expressions', () => {
    expect(() => validateCategoryRule(rule)).not.toThrow()
    expect(() => validateCategoryRule({ ...rule, pattern: '   ' })).toThrow()
    expect(() => validateCategoryRule({ ...rule, amountRange: { minMinorUnits: 20, maxMinorUnits: 10 } })).toThrow()
    expect(() => validateCategoryRule({ ...rule, matchType: 'regex' as never })).toThrow()
  })
  it('normalizes Turkish characters and removes POS/reference noise', () => {
    expect(normalizeTitle('ŞOK MARKET POS 123456 REF: AB-9988 * 12,50 TL')).toBe('sok market tl')
  })
  it('matches only enabled rules of the same kind and respects priority', () => {
    const low = { ...rule, id: 'low', categoryId: 'low', priority: 1 }
    expect(matchCategoryRule('Migros İstanbul', { kind: 'expense' }, [low, rule])?.categoryId).toBe('market')
    expect(matchCategoryRule('Migros', { kind: 'income' }, [rule])).toBeNull()
    expect(matchCategoryRule('Migros', { kind: 'expense' }, [{ ...rule, enabled: false }])).toBeNull()
  })
  it('supports account and amount conditions', () => {
    const constrained = { ...rule, accountId: 'a2', amountRange: { minMinorUnits: 10000, maxMinorUnits: 20000 } }
    expect(matchCategoryRule('Migros', { kind: 'expense', accountId: 'a2', amountMinorUnits: 15000 }, [constrained])).not.toBeNull()
    expect(matchCategoryRule('Migros', { kind: 'expense', accountId: 'a1', amountMinorUnits: 15000 }, [constrained])).toBeNull()
  })
  it('learns only from categorized active non-transfer history and requires support/share', () => {
    const history = [tx('1', 'Migros POS 12345', 'market'), tx('2', 'MİGROS 999999', 'market'), tx('3', 'Migros', 'other'), tx('4', 'Migros', null), { ...tx('5', 'Migros', 'market'), deleted_at: 'now' }]
    const map = buildCategoryLearningMap(history)
    expect(suggestCategory('Migros', { kind: 'expense' }, map)).toMatchObject({ categoryId: 'market', confidence: 2 / 3 })
    expect(suggestCategory('Yeni', { kind: 'expense' }, map)).toBeNull()
  })
  it('does not suggest below the minimum share', () => {
    const map = buildCategoryLearningMap([tx('1', 'Kahve', 'food'), tx('2', 'Kahve', 'other')])
    expect(suggestCategory('Kahve', { kind: 'expense' }, map)).toBeNull()
  })
  it('rejects invalid learning thresholds', () => {
    expect(() => suggestCategory('Kahve', { kind: 'expense' }, new Map(), 0)).toThrow()
  })
})
