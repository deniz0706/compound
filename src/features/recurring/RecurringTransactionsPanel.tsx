import type { FormEvent } from 'react'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Pencil, Plus, Repeat, Trash2, X } from 'lucide-react'
import type { FinancialAccount } from '../../domain/account'
import type { FinancialCategory } from '../../domain/category'
import type { RecurringFrequency, RecurringTransaction } from '../../domain/recurring-transaction'
import type { CurrencyCode } from '../../domain/money'
import { createMoney, formatMoney } from '../../domain/money'
import { CategoryPicker } from '../categories/CategoryPicker'

interface ForecastTotal {
  currency: string
  income: number
  expense: number
}

interface RecurringTransactionsPanelProps {
  accounts: FinancialAccount[]
  categories: FinancialCategory[]
  recurringItems: RecurringTransaction[]
  dueRecurringItems: RecurringTransaction[]
  forecastCount: number
  forecastTotals: ForecastTotal[]
  showForm: boolean
  editingId: string | null
  title: string
  amount: string
  accountId: string
  kind: RecurringTransaction['kind']
  destinationAccountId: string
  autoPost: boolean
  categoryId: string
  frequency: RecurringFrequency
  interval: string
  startDate: string
  endDate: string
  onAdd: () => void
  onCloseForm: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onTitleChange: (value: string) => void
  onAmountChange: (value: string) => void
  onAccountChange: (value: string) => void
  onKindChange: (value: RecurringTransaction['kind']) => void
  onDestinationChange: (value: string) => void
  onAutoPostChange: (value: boolean) => void
  onCategoryChange: (value: string) => void
  onFrequencyChange: (value: RecurringFrequency) => void
  onIntervalChange: (value: string) => void
  onStartDateChange: (value: string) => void
  onEndDateChange: (value: string) => void
  onRecordAllDue: () => void
  onRecord: (item: RecurringTransaction) => void
  recordingId: string | null
  recordAmount: string
  recordDate: string
  onRecordDateChange: (value: string) => void
  onRecordAmountChange: (value: string) => void
  onConfirmRecord: (item: RecurringTransaction) => void
  onCancelRecord: () => void
  onSkip: (item: RecurringTransaction) => void
  onEdit: (item: RecurringTransaction) => void
  onToggle: (item: RecurringTransaction) => void
  onDelete: (id: string) => void
}

export function RecurringTransactionsPanel(props: RecurringTransactionsPanelProps) {
  const {
    accounts, categories, recurringItems, dueRecurringItems, forecastCount, forecastTotals,
    showForm, editingId, title, amount, accountId, kind, destinationAccountId, autoPost,
    categoryId, frequency, interval, startDate, endDate, onAdd, onCloseForm, onSubmit,
    onTitleChange, onAmountChange, onAccountChange, onKindChange, onDestinationChange,
    onAutoPostChange, onCategoryChange, onFrequencyChange, onIntervalChange,
    onStartDateChange, onEndDateChange, onRecordAllDue, onRecord, recordingId, recordAmount, recordDate, onRecordDateChange, onRecordAmountChange, onConfirmRecord, onCancelRecord, onSkip, onEdit,
    onToggle, onDelete
  } = props

  return <>
    <div className="section-heading section-heading-top">
      <div><h2>Gelir, gider ve tekrar planları</h2><p>Maaş, kira, abonelik veya beklediğin tek seferlik ödemeleri tarihe bağla.</p></div>
      <button className="primary-button" onClick={onAdd}><Plus size={16}/> Şablon ekle</button>
    </div>
    <div className="budget-note">Vadesi gelen kayıtları tek tek veya topluca onaylayabilirsin. İstersen seçtiğin şablonlar uygulama açıldığında en fazla 3 kaçırılmış dönem için otomatik işlenir.</div>
    {dueRecurringItems.length > 0 && <section className="due-recurring-banner">
      <div><b>Vadesi gelenler</b><span>{dueRecurringItems.length} tekrarlayan kayıt onay bekliyor.</span></div>
      <button className="primary-button" onClick={onRecordAllDue}>Tümünü sırayla onayla</button>
    </section>}
    <section className="budget-summary recurring-forecast">
      <div><span>Önümüzdeki 90 gün</span><b>{forecastCount} planlı vade</b></div>
      {forecastTotals.map(total => <div key={total.currency}><span>{total.currency} · Beklenen gelir / gider</span><b className="amount-positive">{formatMoney(createMoney(total.income, total.currency as CurrencyCode))}</b><b className="amount-negative">{formatMoney(createMoney(total.expense, total.currency as CurrencyCode))}</b></div>)}
      {!forecastTotals.length && <div><span>Henüz tahmin oluşturacak aktif kayıt yok.</span></div>}
    </section>
    <div className="budget-note">90 günlük tahmin yalnızca planı gösterir. Önümüzdeki 30 gündeki banka/nakit hesabı giderleri, aynı ödeme zaten Ödemeler bölümündeyse çift sayılmadan serbest bakiyeden yumuşak rezerv edilir. Kredi kartı harcamaları rezervasyona eklenmez.</div>
    {showForm && <form className="entry-form" onSubmit={onSubmit}>
      <div className="form-heading"><div><h3>{editingId ? 'Planı düzenle' : 'Yeni gelir/gider planı'}</h3><p>Tek seferlik beklenen geliri veya düzenli tekrarları tanımla.</p></div><button type="button" className="icon-button" onClick={onCloseForm}><X size={17}/></button></div>
      <div className="kind-switch">
        <button type="button" className={kind === 'expense' ? 'selected expense-choice' : ''} onClick={() => onKindChange('expense')}><ArrowUpRight size={16}/> Gider</button>
        <button type="button" className={kind === 'income' ? 'selected income-choice' : ''} onClick={() => onKindChange('income')}><ArrowDownLeft size={16}/> Gelir</button>
        <button type="button" className={kind === 'transfer' ? 'selected transfer-choice' : ''} onClick={() => onKindChange('transfer')}><ArrowLeftRight size={16}/> Transfer</button>
      </div>
      <label>Kayıt adı<input value={title} onChange={event => onTitleChange(event.target.value)} placeholder={kind === 'income' ? 'Örn. Maaş' : 'Örn. Ev kirası'} maxLength={70} required/></label>
      <div className="form-row">
        <label>Tutar<input inputMode="decimal" value={amount} onChange={event => onAmountChange(event.target.value)} placeholder="0,00" required/></label>
        <label>{kind === 'transfer' ? 'Kaynak hesap' : 'Hesap'}<select value={accountId} onChange={event => onAccountChange(event.target.value)} required><option value="">Hesap seç</option>{accounts.filter(item => item.archivedAt == null && (item.type !== 'credit' || kind === 'expense')).map(item => <option key={item.id} value={item.id}>{item.name} · {item.openingBalance.currency}</option>)}</select></label>
      </div>
      {kind !== 'transfer' && <label>Kategori<CategoryPicker categories={categories} kind={kind} value={categoryId} onChange={onCategoryChange} allowNone /></label>}
      {kind === 'transfer' && <label>Hedef hesap<select value={destinationAccountId} onChange={event => onDestinationChange(event.target.value)} required><option value="">Hedef hesap seç</option>{accounts.filter(item => item.archivedAt == null && item.id !== accountId && item.type !== 'credit' && item.openingBalance.currency === accounts.find(account => account.id === accountId)?.openingBalance.currency).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
      <div className="form-row">
        <label>Sıklık<select value={frequency} onChange={event => onFrequencyChange(event.target.value as RecurringFrequency)}><option value="once">Tek seferlik</option><option value="weekly">Haftalık</option><option value="monthly">Aylık</option><option value="yearly">Yıllık</option></select></label>
        {frequency !== 'once' && <label>Her kaç {frequency === 'weekly' ? 'haftada' : frequency === 'monthly' ? 'ayda' : 'yılda'}?<input type="number" min="1" max="12" value={interval} onChange={event => onIntervalChange(event.target.value)} required/></label>}
      </div>
      <div className="form-row">
        <label>İlk vade<input type="date" value={startDate} onChange={event => onStartDateChange(event.target.value)} required/></label>
        <label>Bitiş tarihi (isteğe bağlı)<input type="date" value={endDate} onChange={event => onEndDateChange(event.target.value)}/></label>
      </div>
      <label className="check-label"><input type="checkbox" checked={autoPost} onChange={event => onAutoPostChange(event.target.checked)}/> Vade geldiğinde uygulama açılınca otomatik işle</label>
      <p className="field-hint">Tek seferlik gelirleri (ör. freelance ödeme, prim veya dönemsel iş) beklenen tarihleriyle planlayabilirsin. Tekrarlayan şablonlarda kaçırılan dönemler en fazla 3 vade geriye dönük işlenir.</p>
      <div className="form-actions"><button type="button" className="secondary-button" onClick={onCloseForm}>Vazgeç</button><button className="primary-button" type="submit">Kaydet</button></div>
    </form>}
    {recurringItems.length ? <div className="recurring-list">{[...recurringItems].sort((a, b) => a.nextDueOn.localeCompare(b.nextDueOn)).map(item => {
      const account = accounts.find(candidate => candidate.id === item.accountId)
      const frequencyLabel = item.frequency === 'once' ? 'tek seferlik' : item.frequency === 'weekly' ? 'hafta' : item.frequency === 'monthly' ? 'ay' : 'yıl'
      const intervalLabel = item.frequency === 'once' ? '' : item.interval === 1 ? 'Her' : 'Her ' + item.interval
      return <article className="recurring-item" key={item.id}>
        <div className={'recurring-mark ' + item.kind}>{item.kind === 'income' ? <ArrowDownLeft size={18}/> : <ArrowUpRight size={18}/>}</div>
        <div className="recurring-main">
          <div className="recurring-title"><b>{item.title}</b><span className={'recurring-status ' + item.status}>{item.status === 'active' ? 'Aktif' : item.status === 'paused' ? 'Duraklatıldı' : 'Tamamlandı'}</span></div>
          <span>{account?.name ?? 'Hesap bulunamadı'} · {intervalLabel ? intervalLabel + ' ' : ''}{frequencyLabel} · {item.frequency === 'once' ? 'Tarih' : 'Sonraki vade'} {item.nextDueOn}</span>
          <strong>{formatMoney(item.amount)}</strong>
        </div>
        <div className="recurring-actions">
          <button className="delete-button" onClick={() => onEdit(item)} aria-label="Düzenle"><Pencil size={14}/></button>
          {item.status !== 'completed' && <button className="delete-button" onClick={() => onToggle(item)} title={item.status === 'active' ? 'Duraklat' : 'Devam ettir'}>{item.status === 'active' ? 'Ⅱ' : '▶'}</button>}
          <button className="delete-button" onClick={() => onDelete(item.id)} aria-label="Sil"><Trash2 size={14}/></button>
        </div>
        {item.status === 'active' && <div className="recurring-due-actions"><button className="primary-button" onClick={() => onRecord(item)}>İşleme dönüştür</button><button className="secondary-button" onClick={() => onSkip(item)}>Bu dönemi atla</button></div>}
        {recordingId === item.id && <div className="recurring-due-actions recurring-post-form">
          <label>Gerçekleşen tutar ({item.amount.currency})<input inputMode="decimal" value={recordAmount} onChange={event => onRecordAmountChange(event.target.value)} aria-label={item.title + ' gerçekleşen tutar'} /></label>
          <label>Gerçekleşme tarihi<input type="date" value={recordDate} onChange={event => onRecordDateChange(event.target.value)} required aria-label={item.title + ' gerçekleşme tarihi'} /></label>
          <p className="field-hint">Tutarı ve tarihi gerçekleşene göre düzelt. Planın sonraki dönemlerdeki tutarı ve vade kimliği değişmez.</p>
          <button className="primary-button" onClick={() => onConfirmRecord(item)}>Gerçekleşeni kaydet</button>
          <button className="secondary-button" onClick={onCancelRecord}>Vazgeç</button>
        </div>}
      </article>
    })}</div> : <div className="empty-state"><div className="empty-icon"><Repeat size={21}/></div><b>Henüz gelir/gider planı yok</b><span>Düzenli kayıtları veya beklediğin tek seferlik ödemeleri ekle; tarihleri ve tahminleri burada yönet.</span></div>}
  </>
}
