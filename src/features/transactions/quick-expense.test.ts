import { describe, expect, it } from 'vitest'
import { getQuickExpenseAccountId, getQuickExpenseTitle } from './quick-expense'
import { newRecordMetadata } from '../../domain/record'
import { SYSTEM_CATEGORIES, type FinancialCategory } from '../../domain/category'
import type { FinancialAccount } from '../../domain/account'
import type { FinancialTransaction } from '../../domain/transaction'

const account = (id: string, type: FinancialAccount['type'], archivedAt: string | null = null): FinancialAccount => ({
  ...newRecordMetadata(), id, name: id, type, openingBalance: { minorUnits: 10000, currency: 'TRY' }, institution: null, archivedAt
})
const transaction = (accountId: string): FinancialTransaction => ({
  ...newRecordMetadata(), kind: 'expense', amount: { minorUnits: 100, currency: 'TRY' }, title: 'Son işlem',
  categoryId: null, accountId, destinationAccountId: null, occurredAt: new Date().toISOString(), note: null
})

describe('quick expense defaults', () => {
  it('prefers the most recently used active cash or bank account', () => {
    expect(getQuickExpenseAccountId([account('cash', 'cash'), account('bank', 'bank')], [transaction('bank')])).toBe('bank')
  })
  it('uses the last saved account even when its transaction is backdated', () => {
    const older = { ...transaction('cash'), occurredAt: '2025-01-01T12:00:00.000Z', updated_at: '2026-12-10T10:00:00.000Z' }
    const newer = { ...transaction('bank'), occurredAt: '2024-01-01T12:00:00.000Z', updated_at: '2026-12-11T10:00:00.000Z' }
    expect(getQuickExpenseAccountId([account('cash', 'cash'), account('bank', 'bank')], [older, newer])).toBe('bank')
  })
  it('ignores archived and credit accounts and falls back to the first active account', () => {
    expect(getQuickExpenseAccountId([account('archived', 'bank', new Date().toISOString()), account('card', 'credit'), account('cash', 'cash')], [transaction('card')])).toBe('cash')
  })
  it('returns null when no eligible cash or bank account exists', () => {
    expect(getQuickExpenseAccountId([account('card', 'credit')], [])).toBeNull()
  })
  it('uses custom or built-in category names without requiring a title field', () => {
    expect(getQuickExpenseTitle(SYSTEM_CATEGORIES.find(item => item.name === 'Market' && item.kind === 'expense')!.id, [])).toBe('Market')
    const custom: FinancialCategory = { ...newRecordMetadata(), id: 'custom-coffee', name: 'Kahve', kind: 'expense', parentId: null, color: '#000000', icon: 'coffee', sortOrder: 1, archivedAt: null, isSystem: false }
    expect(getQuickExpenseTitle(custom.id, [custom])).toBe('Kahve')
    expect(getQuickExpenseTitle('', [])).toBe('Harcama')
  })
})
