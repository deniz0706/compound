import type { FinancialAccount } from '../../domain/account'
import type { FinancialTransaction } from '../../domain/transaction'
import { SYSTEM_CATEGORIES, type FinancialCategory } from '../../domain/category'

/** Last active cash/bank account used by the newest transaction; falls back to the first eligible account. */
export function getQuickExpenseAccountId(accounts: FinancialAccount[], transactions: FinancialTransaction[]): string | null {
  const eligible = accounts.filter(account => account.deleted_at === null && account.archivedAt == null && account.type !== 'credit')
  if (eligible.length === 0) return null
  const lastUsedTransaction = [...transactions].sort((a, b) => b.updated_at.localeCompare(a.updated_at) || b.created_at.localeCompare(a.created_at))[0]
  return eligible.find(account => account.id === lastUsedTransaction?.accountId)?.id ?? eligible[0].id
}

/** Quick entries keep a readable title without forcing the user to type one. */
export function getQuickExpenseTitle(categoryId: string, categories: FinancialCategory[]): string {
  if (!categoryId) return 'Harcama'
  return categories.find(category => category.id === categoryId && category.deleted_at === null && category.archivedAt === null)?.name
    ?? SYSTEM_CATEGORIES.find(category => category.id === categoryId)?.name
    ?? 'Harcama'
}
