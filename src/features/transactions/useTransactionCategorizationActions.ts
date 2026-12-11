import type { FinancialTransaction, TransactionKind } from '../../domain/transaction'
import { normalizeTitle } from '../../domain/categorization'
import type { CategoryRule } from '../../domain/categorization'

interface Params {
  transactions: FinancialTransaction[]
  entryTitle: string
  entryCategory: string
  entryKind: TransactionKind
  retroactiveRule: CategoryRule | null
  retroactiveMatches: FinancialTransaction[]
  setCategoryRules: (rules: CategoryRule[]) => void
  setRetroactiveRule: (rule: CategoryRule | null) => void
  setBulkExpenseCategory: (value: string) => void
  setBulkIncomeCategory: (value: string) => void
  setError: (message: string) => void
  saveRule: (rule: CategoryRule) => Promise<void>
  findActiveRules: () => Promise<CategoryRule[]>
  saveMany: (items: FinancialTransaction[]) => Promise<void>
  softDelete: (id: string) => Promise<void>
  reload: () => Promise<void>
}

export function useTransactionCategorizationActions(params: Params) {
  async function saveCategoryAutomationRule() {
    if (!params.entryTitle.trim() || !params.entryCategory || params.entryKind === 'transfer') return
    try {
      const rule: CategoryRule = {
        id: crypto.randomUUID(), pattern: normalizeTitle(params.entryTitle),
        matchType: 'contains', kind: params.entryKind, categoryId: params.entryCategory,
        priority: 100, enabled: true, hitCount: 0
      }
      await params.saveRule(rule)
      params.setCategoryRules(await params.findActiveRules())
      params.setRetroactiveRule(rule)
    } catch (cause) {
      params.setError(cause instanceof Error ? cause.message : 'Kural kaydedilemedi.')
    }
  }

  async function applyRetroactiveRule() {
    if (!params.retroactiveRule || !params.retroactiveMatches.length) return
    try {
      await params.saveMany(params.retroactiveMatches.map(item => ({
        ...item, categoryId: params.retroactiveRule!.categoryId, updated_at: new Date().toISOString()
      })))
      await params.saveRule({
        ...params.retroactiveRule,
        hitCount: params.retroactiveRule.hitCount + params.retroactiveMatches.length
      })
      params.setRetroactiveRule(null)
      await params.reload()
    } catch (cause) {
      params.setError(cause instanceof Error ? cause.message : 'Geçmiş işlemlere kural uygulanamadı.')
    }
  }

  async function applyBulkCategory(items: FinancialTransaction[], categoryId: string) {
    try {
      const now = new Date().toISOString()
      await params.saveMany(items.map(item => ({ ...item, categoryId, updated_at: now })))
      params.setBulkExpenseCategory('')
      params.setBulkIncomeCategory('')
      await params.reload()
    } catch (cause) {
      params.setError(cause instanceof Error ? cause.message : 'Toplu kategorilendirme başarısız.')
    }
  }

  async function deleteTransaction(id: string) {
    await params.softDelete(id)
    await params.reload()
  }

  return { saveCategoryAutomationRule, applyRetroactiveRule, applyBulkCategory, deleteTransaction }
}
