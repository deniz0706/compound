import type { FinancialAccount } from '../../domain/account'
import type { FinancialCategory } from '../../domain/category'
import type { FinancialTransaction, TransactionKind } from '../../domain/transaction'
import type { CurrencyCode } from '../../domain/money'
import { ArrowLeftRight } from 'lucide-react'
import { TransactionRow } from './TransactionRow'

type Props = {
  transactionsExist: boolean
  accounts: FinancialAccount[]
  categories: FinancialCategory[]
  pageItems: FinancialTransaction[]
  filteredCount: number
  page: number
  totalPages: number
  search: string
  onSearchChange: (value: string) => void
  kindFilter: 'all' | TransactionKind
  onKindFilterChange: (value: 'all' | TransactionKind) => void
  accountFilter: string
  onAccountFilterChange: (value: string) => void
  fromDate: string
  onFromDateChange: (value: string) => void
  toDate: string
  onToDateChange: (value: string) => void
  amountCurrency: CurrencyCode
  onAmountCurrencyChange: (value: CurrencyCode) => void
  minimumAmount: string
  onMinimumAmountChange: (value: string) => void
  maximumAmount: string
  onMaximumAmountChange: (value: string) => void
  onPageChange: (value: number) => void
  onDelete: (id: string) => void
  onEdit: (transaction: FinancialTransaction) => void
}

export function TransactionListPanel(props: Props) {
  const {
    transactionsExist, accounts, categories, pageItems, filteredCount, page, totalPages,
    search, onSearchChange, kindFilter, onKindFilterChange, accountFilter,
    onAccountFilterChange, fromDate, onFromDateChange, toDate, onToDateChange,
    amountCurrency, onAmountCurrencyChange, minimumAmount, onMinimumAmountChange,
    maximumAmount, onMaximumAmountChange, onPageChange, onDelete, onEdit
  } = props

  if (!transactionsExist) return <div className="empty-state"><div className="empty-icon"><ArrowLeftRight size={21} /></div><b>İşlem geçmişin boş</b><span>Bir hesap oluşturduktan sonra ilk gelir veya giderini ekleyebilirsin.</span></div>

  return <>
    <div className="transaction-filters transaction-filters-primary">
      <label className="search-field"><span>İşlem ara</span><input type="search" value={search} onChange={event => onSearchChange(event.target.value)} placeholder="İsim, kategori veya hesap..." /></label>
      <label><span>Tür</span><select value={kindFilter} onChange={event => onKindFilterChange(event.target.value as 'all' | TransactionKind)}><option value="all">Tüm işlemler</option><option value="income">Gelir</option><option value="expense">Gider</option><option value="transfer">Transfer</option></select></label>
      <label><span>Hesap</span><select value={accountFilter} onChange={event => onAccountFilterChange(event.target.value)}><option value="all">Tüm hesaplar</option>{accounts.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
    </div>
    <details className="transaction-advanced-filters">
      <summary>Gelişmiş filtreler <span>Tarih ve tutar aralığı</span></summary>
      <div className="transaction-filters transaction-filters-advanced">
        <label><span>Başlangıç tarihi</span><input type="date" value={fromDate} onChange={event => onFromDateChange(event.target.value)} /></label>
        <label><span>Bitiş tarihi</span><input type="date" value={toDate} onChange={event => onToDateChange(event.target.value)} /></label>
        <label><span>Tutar para birimi</span><select value={amountCurrency} onChange={event => onAmountCurrencyChange(event.target.value as CurrencyCode)}><option value="TRY">TRY</option><option value="USD">USD</option><option value="EUR">EUR</option></select></label>
        <label><span>En az tutar</span><input inputMode="decimal" value={minimumAmount} onChange={event => onMinimumAmountChange(event.target.value)} placeholder="0,00" /></label>
        <label><span>En fazla tutar</span><input inputMode="decimal" value={maximumAmount} onChange={event => onMaximumAmountChange(event.target.value)} placeholder="0,00" /></label>
      </div>
    </details>
    <div className="panel-card transaction-list">{filteredCount ? pageItems.map(item => <TransactionRow key={item.id} item={item} accounts={accounts} categories={categories} onDelete={onDelete} onEdit={onEdit} />) : <div className="empty-state"><div className="empty-icon"><ArrowLeftRight size={21} /></div><b>Eşleşen işlem bulunamadı</b><span>Arama veya filtrelerini değiştirerek tekrar dene.</span></div>}</div>
    <div className="transaction-pagination">
      <span>{filteredCount} işlem · Sayfa {page}/{totalPages}</span>
      <div>
        <button type="button" className="secondary-button" disabled={page <= 1} onClick={() => onPageChange(Math.max(1, page - 1))}>Önceki</button>
        <button type="button" className="secondary-button" disabled={page >= totalPages} onClick={() => onPageChange(Math.min(totalPages, page + 1))}>Sonraki</button>
      </div>
    </div>
  </>
}
