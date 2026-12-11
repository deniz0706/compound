import type { FormEventHandler } from 'react'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, X } from 'lucide-react'
import type { FinancialAccount } from '../../domain/account'
import type { FinancialCategory } from '../../domain/category'
import type { FinancialTransaction, TransactionKind } from '../../domain/transaction'
import { suggestCategory } from '../../domain/categorization'
import { CategoryPicker } from '../categories/CategoryPicker'

type Props = {
  accounts: FinancialAccount[]
  transactions: FinancialTransaction[]
  categories: FinancialCategory[]
  recentTitles: string[]
  show: boolean
  editingId: string | null
  quickAddMode: boolean
  onQuickAddModeChange: (value: boolean) => void
  kind: TransactionKind
  onKindChange: (value: TransactionKind) => void
  amount: string
  onAmountChange: (value: string) => void
  accountId: string
  onAccountChange: (value: string) => void
  title: string
  onTitleChange: (value: string) => void
  categoryId: string
  onCategoryChange: (value: string) => void
  categorySuggestion: ReturnType<typeof suggestCategory> | null
  onSaveCategoryRule: () => void
  onRepeatLast: () => void
  splitEnabled: boolean
  onSplitEnabledChange: (value: boolean) => void
  splitCategoryId: string
  onSplitCategoryChange: (value: string) => void
  splitAmount: string
  onSplitAmountChange: (value: string) => void
  tags: string
  onTagsChange: (value: string) => void
  installmentEnabled: boolean
  onInstallmentEnabledChange: (value: boolean) => void
  installmentCount: string
  onInstallmentCountChange: (value: string) => void
  installmentFirstDueOn: string
  onInstallmentFirstDueOnChange: (value: string) => void
  destinationAccountId: string
  onDestinationChange: (value: string) => void
  date: string
  onDateChange: (value: string) => void
  onClose: () => void
  onSubmit: FormEventHandler<HTMLFormElement>
  saving?: boolean
}

export function TransactionEntrySheet(props: Props) {
  const {
    accounts, transactions, categories, recentTitles, show, editingId, quickAddMode,
    onQuickAddModeChange, kind, onKindChange, amount, onAmountChange, accountId,
    onAccountChange, title, onTitleChange, categoryId, onCategoryChange,
    categorySuggestion, onSaveCategoryRule, onRepeatLast, splitEnabled,
    onSplitEnabledChange, splitCategoryId, onSplitCategoryChange, splitAmount,
    onSplitAmountChange, tags, onTagsChange, installmentEnabled,
    onInstallmentEnabledChange, installmentCount, onInstallmentCountChange,
    installmentFirstDueOn, onInstallmentFirstDueOnChange, destinationAccountId,
    onDestinationChange, date, onDateChange, onClose, onSubmit, saving = false
  } = props
  if (!show) return null
  const selectedAccount = accounts.find(account => account.id === accountId)
  const editingTransaction = editingId ? transactions.find(item => item.id === editingId) : undefined
  const frequentCategories = kind === 'transfer' ? [] : categories
    .filter(category => category.deleted_at === null && category.archivedAt === null && category.kind === kind)
    .map(category => {
      const matching = transactions.filter(item => item.kind === kind && item.categoryId === category.id)
      return { category, count: matching.length, latest: matching.reduce((value, item) => Math.max(value, new Date(item.updated_at).getTime()), 0) }
    })
    .sort((a, b) => b.count - a.count || b.latest - a.latest)
    .slice(0, 6)

  return <div className="transaction-entry-overlay" onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <form className="entry-form transaction-entry-sheet" onSubmit={onSubmit}>
      <div className="form-heading"><div><h3>{editingId ? 'İşlemi düzenle' : 'Yeni işlem'}</h3><p>Finansal hareketini yerel cihazına kaydet.</p></div><button type="button" className="icon-button" onClick={onClose}><X size={17} /></button></div>
      {quickAddMode && !editingId && <div className="quick-add-heading"><span>Hızlı kayıt · {selectedAccount?.name ?? 'Hesap seçilmedi'}</span><button type="button" className="text-button" onClick={() => onQuickAddModeChange(false)}>Detayları aç</button></div>}<div className="kind-switch">
        <button type="button" className={kind === 'expense' ? 'selected expense-choice' : ''} onClick={() => onKindChange('expense')}><ArrowUpRight size={16} /> Gider</button>
        <button type="button" className={kind === 'income' ? 'selected income-choice' : ''} onClick={() => onKindChange('income')}><ArrowDownLeft size={16} /> Gelir</button>
        {!quickAddMode && <button type="button" className={kind === 'transfer' ? 'selected transfer-choice' : ''} onClick={() => onKindChange('transfer')}><ArrowLeftRight size={16} /> Transfer</button>}
      </div>
      <div className="form-row">
        <label className="money-entry-label">Tutar<div className="money-input-shell"><span>{selectedAccount?.openingBalance.currency ?? 'TRY'}</span><input className="money-entry-input" inputMode="decimal" value={amount} onChange={event => onAmountChange(event.target.value)} placeholder="0,00" required /></div></label>
        {!quickAddMode && <label>Hesap<select value={accountId} onChange={event => onAccountChange(event.target.value)} required><option value="">Hesap seç</option>{accounts.map(account => <option key={account.id} value={account.id} disabled={account.archivedAt != null}>{account.name}{account.archivedAt ? ' · Arşivli' : ''} ({account.openingBalance.currency})</option>)}</select></label>}
      </div>
      {!quickAddMode && <label>İşlem adı<input list="transaction-title-suggestions" value={title} onChange={event => onTitleChange(event.target.value)} placeholder={kind === 'expense' ? 'Örn. Market alışverişi' : kind === 'income' ? 'Örn. Maaş' : 'Örn. Hesaplar arası aktarım'} required maxLength={70} /><datalist id="transaction-title-suggestions">{recentTitles.map(item => <option key={item} value={item} />)}</datalist></label>}{quickAddMode && <p className="quick-entry-hint">İşlem adı kategoriye göre otomatik oluşturulur.</p>}
      {kind !== 'transfer' && <>
        {quickAddMode && !editingId ? <section className="quick-category-section">
          <div className="quick-category-heading"><b>Hızlı kategori</b><span>En sık kullandıkların</span></div>
          <div className="quick-category-chips">
            {frequentCategories.map(({ category, count }) => <button key={category.id} type="button" className={categoryId === category.id ? 'quick-category-chip selected' : 'quick-category-chip'} onClick={() => onCategoryChange(category.id)}>
              <span>{category.name}</span>{count > 0 && <small>{count}</small>}
            </button>)}
          </div>
          <label className="quick-category-all">Diğer kategori<CategoryPicker categories={categories} kind={kind} value={categoryId} onChange={onCategoryChange} allowNone /></label>
        </section> : <label>Kategori<CategoryPicker categories={categories} kind={kind} value={categoryId} onChange={onCategoryChange} allowNone /></label>}
        {categorySuggestion && categorySuggestion.categoryId !== categoryId && <button type="button" className="category-suggestion" onClick={() => onCategoryChange(categorySuggestion.categoryId)}>Öneriyi uygula: {categories.find(item => item.id === categorySuggestion.categoryId)?.name ?? 'Kategori'} · %{Math.round(categorySuggestion.confidence * 100)}<small>{categorySuggestion.reason}</small></button>}
        {categoryId && title.trim() && !editingId && <button type="button" className="text-button" onClick={onSaveCategoryRule}>Bunu hep uygula</button>}
      </>}
      {quickAddMode && !editingId && transactions.length > 0 && <button type="button" className="text-button quick-repeat-last" onClick={onRepeatLast}>Son işlemin bilgilerini getir</button>}
      {!quickAddMode && kind !== 'transfer' && <div className="transaction-extra-fields">
        <label className="check-label"><input type="checkbox" checked={splitEnabled} onChange={event => onSplitEnabledChange(event.target.checked)} /> İşlemi iki kategoriye böl</label>
        {splitEnabled && <div className="form-row"><label>İkinci kategori<CategoryPicker categories={categories} kind={kind} value={splitCategoryId} onChange={onSplitCategoryChange} required /></label><label>İkinci kategori tutarı<input inputMode="decimal" value={splitAmount} onChange={event => onSplitAmountChange(event.target.value)} placeholder="0,00" required /></label></div>}
      </div>}
      {!quickAddMode && <label>Etiketler (virgülle ayır)<input value={tags} onChange={event => onTagsChange(event.target.value)} placeholder="market, aile, iş" maxLength={200} /></label>}
      {kind === 'expense' && selectedAccount?.type === 'credit' && <div className="installment-entry">
        <label className="check-label"><input type="checkbox" checked={installmentEnabled || Boolean(editingTransaction?.installmentPlan)} disabled={Boolean(editingTransaction?.installmentPlan)} onChange={event => onInstallmentEnabledChange(event.target.checked)} /> Taksitli alışveriş</label>
        {installmentEnabled && !editingId && <div className="form-row">
          <label>Taksit sayısı<select value={installmentCount} onChange={event => onInstallmentCountChange(event.target.value)}>{Array.from({ length: 35 }, (_, index) => index + 2).map(count => <option key={count} value={count}>{count} taksit</option>)}</select></label>
          <label>İlk taksit tarihi<input type="date" value={installmentFirstDueOn} onChange={event => onInstallmentFirstDueOnChange(event.target.value)} required /></label>
        </div>}
        {editingTransaction?.installmentPlan && <p className="field-hint">Bu alışverişin taksit planı mevcut. Planı ödeme takviminden takip et.</p>}
        <p className="field-hint">Alışverişin tamamı kart borcuna bir kez eklenir. Kart ödemesini ayrıca banka → kart transferi olarak kaydet.</p>
      </div>}
      {!quickAddMode && kind === 'transfer' && <label>Hedef hesap<select value={destinationAccountId} onChange={event => onDestinationChange(event.target.value)} required><option value="">Hedef hesap seç</option>{accounts.filter(account => account.archivedAt == null && account.id !== accountId && account.openingBalance.currency === selectedAccount?.openingBalance.currency).map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>}
      {!quickAddMode && <label>Tarih<input type="date" value={date} onChange={event => onDateChange(event.target.value)} required /></label>}
      {!accounts.length && <p className="form-hint">İşlem kaydetmek için önce Hesaplar bölümünden hesap oluştur.</p>}
      <div className="form-actions"><button type="button" className="secondary-button" onClick={onClose}>Vazgeç</button><button className="primary-button" type="submit" disabled={!accounts.length || saving}>{saving ? 'Kaydediliyor…' : editingId ? 'Değişiklikleri kaydet' : quickAddMode ? 'Hızlıca kaydet' : 'İşlemi kaydet'}</button></div>
    </form>
  </div>
}
