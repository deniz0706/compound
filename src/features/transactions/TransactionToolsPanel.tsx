import type { FormEventHandler } from 'react'
import type { FinancialAccount } from '../../domain/account'
import type { FinancialCategory, CategoryKind } from '../../domain/category'
import type { FinancialTransaction } from '../../domain/transaction'
import type { CategoryRule } from '../../domain/categorization'
import type { SubscriptionSuggestion } from '../../domain/subscription-detection'
import { StatementImportPanel } from '../imports/StatementImportPanel'
import { AccountMaintenancePanel } from '../accounts/AccountMaintenancePanel'
import { CategoryManager } from '../categories/CategoryManager'

type Props = {
  accounts: FinancialAccount[]
  transactions: FinancialTransaction[]
  categories: FinancialCategory[]
  rules: CategoryRule[]
  onImport: (items: FinancialTransaction[]) => Promise<void>
  onUndoImport: (batchId: string) => Promise<number>
  onSaveTransaction: (item: FinancialTransaction) => Promise<void>
  onArchiveAccount: (id: string) => Promise<void>
  onUnarchiveAccount: (id: string) => Promise<void>
  onCreateRecurring: (suggestion: SubscriptionSuggestion) => Promise<void>
  unassignedExpenses: FinancialTransaction[]
  unassignedIncomes: FinancialTransaction[]
  bulkExpenseCategory: string
  onBulkExpenseCategoryChange: (value: string) => void
  bulkIncomeCategory: string
  onBulkIncomeCategoryChange: (value: string) => void
  onApplyBulkCategory: (items: FinancialTransaction[], categoryId: string) => void
  retroactiveRule: CategoryRule | null
  retroactiveMatches: FinancialTransaction[]
  onDismissRetroactiveRule: () => void
  onApplyRetroactiveRule: () => void
  showCategoryForm: boolean
  editingCategoryId: string | null
  onToggleCategoryForm: () => void
  categoryName: string
  onCategoryNameChange: (value: string) => void
  categoryKind: CategoryKind
  onCategoryKindChange: (value: CategoryKind) => void
  categoryParentId: string
  onCategoryParentChange: (value: string) => void
  categoryColor: string
  onCategoryColorChange: (value: string) => void
  categoryIcon: string
  onCategoryIconChange: (value: string) => void
  onSubmitCategory: FormEventHandler<HTMLFormElement>
  onEditCategory: (category: FinancialCategory) => void
  onMergeCategory: (id: string) => void
  onArchiveCategory: (id: string) => void
}

export function TransactionToolsPanel(props: Props) {
  const {
    accounts, transactions, categories, rules, onImport, onUndoImport, onSaveTransaction,
    onArchiveAccount, onUnarchiveAccount, onCreateRecurring, unassignedExpenses,
    unassignedIncomes, bulkExpenseCategory, onBulkExpenseCategoryChange,
    bulkIncomeCategory, onBulkIncomeCategoryChange, onApplyBulkCategory,
    retroactiveRule, retroactiveMatches, onDismissRetroactiveRule,
    onApplyRetroactiveRule, showCategoryForm, editingCategoryId, onToggleCategoryForm,
    categoryName, onCategoryNameChange, categoryKind, onCategoryKindChange,
    categoryParentId, onCategoryParentChange, categoryColor, onCategoryColorChange,
    categoryIcon, onCategoryIconChange, onSubmitCategory, onEditCategory,
    onMergeCategory, onArchiveCategory
  } = props

  return <details className="transaction-utilities">
    <summary>İçe aktarma, otomasyon ve kategori yönetimi <span>CSV · SMS · Abonelik · Kategoriler</span></summary>
    <div className="transaction-tools-grid">
      <StatementImportPanel accounts={accounts} transactions={transactions} categories={categories} rules={rules} onImport={onImport} onUndo={onUndoImport} />
      <AccountMaintenancePanel sections={['sms', 'subscriptions']} accounts={accounts} transactions={transactions} onSave={onSaveTransaction} onArchive={onArchiveAccount} onUnarchive={onUnarchiveAccount} onCreateRecurring={onCreateRecurring} />
    </div>
    {(unassignedExpenses.length > 0 || unassignedIncomes.length > 0) && <section className="panel-card unassigned-panel">
      <div className="panel-title"><div><h3>Kategorisizler</h3><p>Kategori atanmamış işlemleri tek seferde düzenle.</p></div><span>{unassignedExpenses.length + unassignedIncomes.length}</span></div>
      {unassignedExpenses.length > 0 && <div className="unassigned-row"><span>Gider · {unassignedExpenses.length} işlem</span><select value={bulkExpenseCategory} onChange={event => onBulkExpenseCategoryChange(event.target.value)}><option value="">Gider kategorisi seç</option>{categories.filter(item => item.kind === 'expense' && item.archivedAt === null).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select><button className="secondary-button" disabled={!bulkExpenseCategory} onClick={() => onApplyBulkCategory(unassignedExpenses, bulkExpenseCategory)}>Uygula</button></div>}
      {unassignedIncomes.length > 0 && <div className="unassigned-row"><span>Gelir · {unassignedIncomes.length} işlem</span><select value={bulkIncomeCategory} onChange={event => onBulkIncomeCategoryChange(event.target.value)}><option value="">Gelir kategorisi seç</option>{categories.filter(item => item.kind === 'income' && item.archivedAt === null).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select><button className="secondary-button" disabled={!bulkIncomeCategory} onClick={() => onApplyBulkCategory(unassignedIncomes, bulkIncomeCategory)}>Uygula</button></div>}
    </section>}
    {retroactiveRule && <section className="retroactive-rule-panel">
      <div><b>Geçmişe dönük kural önizlemesi</b><span>“{retroactiveRule.pattern}” ifadesiyle eşleşen {retroactiveMatches.length} kategorisiz {retroactiveRule.kind === 'expense' ? 'gider' : 'gelir'} bulundu. Mevcut kategorili işlemler değiştirilmez.</span></div>
      <div className="form-actions"><button className="secondary-button" onClick={onDismissRetroactiveRule}>Vazgeç</button><button className="primary-button" disabled={!retroactiveMatches.length} onClick={onApplyRetroactiveRule}>Eşleşenleri kategorilendir</button></div>
    </section>}
    <CategoryManager
      categories={categories}
      showForm={showCategoryForm}
      editingCategoryId={editingCategoryId}
      onToggleForm={onToggleCategoryForm}
      name={categoryName}
      onNameChange={onCategoryNameChange}
      kind={categoryKind}
      onKindChange={onCategoryKindChange}
      parentId={categoryParentId}
      onParentChange={onCategoryParentChange}
      color={categoryColor}
      onColorChange={onCategoryColorChange}
      icon={categoryIcon}
      onIconChange={onCategoryIconChange}
      onSubmit={onSubmitCategory}
      onEdit={onEditCategory}
      onMerge={onMergeCategory}
      onArchive={onArchiveCategory}
    />
  </details>
}
