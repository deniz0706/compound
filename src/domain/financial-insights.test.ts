import { describe, expect, it } from 'vitest'
import { buildFinancialInsights } from './financial-insights'
import type { CategoryBudget } from './budget'
import type { FinancialCategory } from './category'
import type { FinancialTransaction } from './transaction'

const metadata = { id: 'record-1', created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z', deleted_at: null, owner_id: null }

const category: FinancialCategory = {
  ...metadata, id: 'food', name: 'Yeme içme', kind: 'expense', parentId: null,
  color: '#000000', icon: 'utensils', sortOrder: 1, archivedAt: null, isSystem: false
}

const budget: CategoryBudget = {
  ...metadata, id: 'food-budget', categoryId: 'food',
  amount: { minorUnits: 100_000, currency: 'TRY' }, period: 'monthly',
  startsOn: '2026-12-01', includeDescendants: false
}

const expense: FinancialTransaction = {
  ...metadata, id: 'food-expense', kind: 'expense',
  amount: { minorUnits: 85_000, currency: 'TRY' }, title: 'Market ve yemek',
  categoryId: 'food', accountId: 'bank', destinationAccountId: null,
  occurredAt: '2026-12-05T12:00:00.000Z', note: null
}

describe('buildFinancialInsights', () => {
  it('explains budget usage and remaining amount from current-month transactions', () => {
    const insights = buildFinancialInsights({
      spendablePositions: [], cashflowForecast: [], budgets: [budget], categories: [category],
      transactions: [expense], monthIncome: 200_000, monthExpense: 85_000,
      savingsRate: 57.5, referenceDate: new Date('2026-12-10T12:00:00')
    })
    expect(insights[0]).toMatchObject({
      id: 'budget-food-budget', severity: 'warning',
      title: 'Yeme içme bütçesinin %85’i kullanıldı',
      amountMinorUnits: 15_000, currency: 'TRY'
    })
    expect(insights[0].reason).toContain('₺1.000,00')
  })

  it('prioritizes a negative spendable balance as critical', () => {
    const insights = buildFinancialInsights({
      spendablePositions: [{ currency: 'TRY', balanceMinorUnits: 50_000, reservedMinorUnits: 70_000, spendableMinorUnits: -20_000 }],
      cashflowForecast: [], budgets: [], categories: [], transactions: [],
      monthIncome: 0, monthExpense: 0, savingsRate: null,
      referenceDate: new Date('2026-12-10T12:00:00')
    })
    expect(insights[0]).toMatchObject({ id: 'negative-spendable-try', severity: 'critical', amountMinorUnits: 20_000 })
  })

  it('reports missing exchange rates without fabricating a net-worth total', () => {
    const insights = buildFinancialInsights({
      spendablePositions: [], cashflowForecast: [], budgets: [], categories: [], transactions: [],
      monthIncome: 0, monthExpense: 0, savingsRate: null, missingCurrencies: ['USD', 'EUR'],
      referenceDate: new Date('2026-12-10T12:00:00')
    })
    expect(insights[0]).toMatchObject({ id: 'missing-exchange-rates', severity: 'warning' })
    expect(insights[0].summary).toContain('USD, EUR')
  })

  it('does not create a savings insight when there is no recorded income', () => {
    const insights = buildFinancialInsights({
      spendablePositions: [], cashflowForecast: [], budgets: [], categories: [], transactions: [],
      monthIncome: 0, monthExpense: 50_000, savingsRate: null,
      referenceDate: new Date('2026-12-10T12:00:00')
    })
    expect(insights).toEqual([])
  })
  it('explains missing and stale asset prices separately from exchange rates', () => {
    const insights = buildFinancialInsights({
      spendablePositions: [], cashflowForecast: [], budgets: [], categories: [], transactions: [],
      monthIncome: 0, monthExpense: 0, savingsRate: null,
      missingAssets: ['gold:gram:24k'], staleAssets: ['gold:quarter:22k']
    })
    expect(insights).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'missing-asset-valuations', action: expect.stringContaining('Altın & Varlıklar') }),
      expect.objectContaining({ id: 'stale-asset-valuations', action: expect.stringContaining('snapshotını') })
    ]))
  })

})
