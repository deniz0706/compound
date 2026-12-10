import type { FormEvent } from 'react'
import { CreditCard, Pencil, Plus, Trash2, X } from 'lucide-react'
import type { CategoryBudget } from '../../domain/budget'
import { calculateBudgetSpent } from '../../domain/budget'
import type { FinancialCategory } from '../../domain/category'
import type { FinancialTransaction } from '../../domain/transaction'
import { createMoney, formatMoney, type CurrencyCode } from '../../domain/money'
import { recommendBudgetsFromHistory, calculateBudgetTrend } from '../../domain/financial-planning'
import { localMonthKey } from '../../domain/date'
import { CategoryPicker } from '../categories/CategoryPicker'

interface BudgetPanelProps {
  budgets: CategoryBudget[]
  transactions: FinancialTransaction[]
  categories: FinancialCategory[]
  monthPrefix: string
  showForm: boolean
  editingBudgetId: string | null
  categoryId: string
  amount: string
  includeDescendants: boolean
  onStartCreate: () => void
  onCloseForm: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onCategoryChange: (value: string) => void
  onAmountChange: (value: string) => void
  onIncludeDescendantsChange: (value: boolean) => void
  onEdit: (budget: CategoryBudget) => void
  onDelete: (id: string) => void
  onApplySuggestion: (categoryId: string, amountMinorUnits: number, currency: CurrencyCode) => void
}

export function BudgetPanel(props: BudgetPanelProps) {
  const {
    budgets, transactions, categories, monthPrefix, showForm, editingBudgetId, categoryId, amount,
    includeDescendants, onStartCreate, onCloseForm, onSubmit, onCategoryChange, onAmountChange,
    onIncludeDescendantsChange, onEdit, onDelete, onApplySuggestion
  } = props
  const suggestions = recommendBudgetsFromHistory(transactions).filter(item =>
    item.currency === 'TRY' &&
    categories.some(category => category.id === item.categoryId && category.archivedAt === null) &&
    !budgets.some(budget => budget.categoryId === item.categoryId && budget.startsOn.slice(0, 7) === monthPrefix)
  )
  const monthBudgets = budgets.filter(item => item.startsOn.slice(0, 7) === monthPrefix && item.amount.currency === 'TRY')
  const monthExpenses = transactions.filter(item => item.kind === 'expense' && localMonthKey(new Date(item.occurredAt)) === monthPrefix && item.amount.currency === 'TRY')
  const totalLimit = monthBudgets.reduce((sum, item) => sum + item.amount.minorUnits, 0)
  const totalSpent = monthBudgets.reduce((sum, item) => sum + calculateBudgetSpent(item, categories, monthExpenses), 0)

  return <>
    <div className="section-heading section-heading-top"><div><h2>Aylık bütçelerin</h2><p>Kategorilere limit koy; harcadığın ve kalan tutarı takip et.</p></div><button className="primary-button" onClick={onStartCreate}><Plus size={16} /> Bütçe ekle</button></div>
    <div className="budget-note">Bütçeler şu an TRY ve takvim ayı bazında çalışır. Harcamalar, işlemlerde seçtiğin kategoriye göre hesaplanır.</div>
    {suggestions.length > 0 && <section className="panel-card budget-suggestions"><div className="panel-title"><div><h2>Geçmiş harcamalardan bütçe önerileri</h2><p>Son üç tamamlanmış ayın ortalaması + %10 tampon. Mevcut ay dahil değil.</p></div></div>
      {suggestions.slice(0, 6).map(item => {
        const category = categories.find(value => value.id === item.categoryId)
        return <article className="budget-suggestion-row" key={item.categoryId}>
          <div><b>{category?.name ?? 'Arşivli kategori'}</b><small>Ortalama {formatMoney(createMoney(item.averageMonthlyMinorUnits, item.currency))} · {item.monthsObserved}/3 ay</small></div>
          <strong>{formatMoney(createMoney(item.recommendedMinorUnits, item.currency))}</strong>
          <button className="subtle-button" type="button" onClick={() => onApplySuggestion(item.categoryId, item.recommendedMinorUnits, item.currency as CurrencyCode)}>Tek dokunuşla uygula</button>
        </article>
      })}
    </section>}
    {showForm && <form className="entry-form" onSubmit={onSubmit}>
      <div className="form-heading"><div><h3>{editingBudgetId ? 'Bütçeyi düzenle' : 'Yeni aylık bütçe'}</h3><p>Bu ay için kategori harcama limiti belirle.</p></div><button type="button" className="icon-button" onClick={onCloseForm}><X size={17} /></button></div>
      <label>Kategori<CategoryPicker categories={categories} kind="expense" value={categoryId} onChange={onCategoryChange} required /></label>
      <label>Aylık limit (TRY)<input inputMode="decimal" value={amount} onChange={event => onAmountChange(event.target.value)} placeholder="Örn. 5.000,00" required /></label>
      <label className="check-label"><input type="checkbox" checked={includeDescendants} onChange={event => onIncludeDescendantsChange(event.target.checked)} /> Alt kategorilerin harcamalarını da dahil et</label>
      <div className="form-actions"><button type="button" className="secondary-button" onClick={onCloseForm}>Vazgeç</button><button className="primary-button" type="submit">{editingBudgetId ? 'Değişiklikleri kaydet' : 'Bütçeyi kaydet'}</button></div>
    </form>}
    {monthBudgets.length > 0 && <div className="budget-summary"><div><span>Toplam limit</span><b>{formatMoney(createMoney(totalLimit, 'TRY'))}</b></div><div><span>Bu kategorilerde harcanan</span><b>{formatMoney(createMoney(totalSpent, 'TRY'))}</b></div><div><span>Kalan</span><b className={totalLimit - totalSpent < 0 ? 'amount-negative' : 'amount-positive'}>{formatMoney(createMoney(totalLimit - totalSpent, 'TRY'))}</b></div></div>}
    {monthBudgets.length ? <div className="budget-list">{monthBudgets.map(budget => {
      const spent = calculateBudgetSpent(budget, categories, monthExpenses)
      const remaining = budget.amount.minorUnits - spent
      const percent = Math.round(spent / budget.amount.minorUnits * 100)
      const history = recommendBudgetsFromHistory(transactions).find(item => item.categoryId === budget.categoryId && item.currency === budget.amount.currency)
      const trend = history ? calculateBudgetTrend(history.monthlyTotals, budget.amount.minorUnits) : null
      return <article className="budget-item" key={budget.id}>
        <div className="budget-item-top"><div><b>{categories.find(category => category.id === budget.categoryId)?.name ?? budget.categoryId}</b><span>{formatMoney(createMoney(spent, 'TRY'))} / {formatMoney(budget.amount)}</span></div><strong className={remaining < 0 ? 'amount-negative' : 'amount-positive'}>{remaining < 0 ? 'Limit aşıldı' : formatMoney(createMoney(remaining, 'TRY')) + ' kaldı'}</strong></div>
        <div className="budget-track"><span className={percent > 100 ? 'over' : ''} style={{ width: Math.min(percent, 100) + '%' }} /></div>
        {trend && (trend.trend === 'rising' || trend.overLimitMonths > 0) && <p className="budget-trend-warning">{trend.trend === 'rising' ? 'Son aylarda harcama yükseliyor. ' : ''}{trend.overLimitMonths > 0 ? 'Son 3 ayın ' + trend.overLimitMonths + ' ayında limit aşıldı.' : ''}</p>}
        <div className="budget-item-bottom"><span>{percent}% kullanıldı</span><div><button className="delete-button" onClick={() => onEdit(budget)} aria-label={budget.categoryId + ' bütçesini düzenle'}><Pencil size={14} /></button><button className="delete-button" onClick={() => onDelete(budget.id)} aria-label={budget.categoryId + ' bütçesini sil'}><Trash2 size={14} /></button></div></div>
      </article>
    })}</div> : <div className="empty-state"><div className="empty-icon"><CreditCard size={21} /></div><b>Bu ay için bütçe yok</b><span>İlk kategori limitini belirle; harcamaların otomatik takip edilsin.</span></div>}
  </>
}
