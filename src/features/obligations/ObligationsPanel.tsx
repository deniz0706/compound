import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { CreditCard, Trash2, X } from 'lucide-react'
import type { FinancialAccount } from '../../domain/account'
import type { FinancialObligation } from '../../domain/obligation'
import type { FinancialTransaction } from '../../domain/transaction'
import type { CurrencyCode } from '../../domain/money'
import { createMoney, formatMoney } from '../../domain/money'
import { forecastRecurringOccurrences } from '../../domain/recurring-transaction'
import type { SubscriptionSuggestion } from '../../domain/subscription-detection'
import { AccountMaintenancePanel } from '../accounts/AccountMaintenancePanel'
import { getCardStatementMinimumDueRemainingMinorUnits, type CardStatementRecord } from '../../domain/card-statement-record'
import { IndexedDbCardStatementRepository } from '../../infrastructure/database/card-statement-repository'
import { localDateString } from '../../domain/date'
import { getInstallmentPaidMinorUnits } from '../../domain/installment-plan'

type ForecastRows = ReturnType<typeof forecastRecurringOccurrences>

interface ObligationsPanelProps {
  accounts: FinancialAccount[]
  transactions: FinancialTransaction[]
  obligations: FinancialObligation[]
  forecastRows: ForecastRows
  showForm: boolean
  title: string
  amount: string
  currency: CurrencyCode
  dueOn: string
  accountId: string
  onToggleForm: () => void
  onCloseForm: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onTitleChange: (value: string) => void
  onAmountChange: (value: string) => void
  onCurrencyChange: (value: CurrencyCode) => void
  onDueOnChange: (value: string) => void
  onAccountChange: (value: string) => void
  onUpdateInstallment: (transaction: FinancialTransaction, index: number, status: 'pending' | 'paid') => void
  onReconcileInstallmentPayment: (transaction: FinancialTransaction) => Promise<{ allocatedMinorUnits: number; installmentCount: number }>
  onUnreconcileInstallmentPayment: (transaction: FinancialTransaction) => Promise<number>
  onUpdateObligation: (item: FinancialObligation, status: FinancialObligation['status']) => void
  onDeleteObligation: (id: string) => void
  onSaveTransaction: (item: FinancialTransaction) => Promise<void>
  onArchiveAccount: (id: string) => Promise<void>
  onUnarchiveAccount: (id: string) => Promise<void>
}

const cardStatementRepository = new IndexedDbCardStatementRepository()

export function ObligationsPanel(props: ObligationsPanelProps) {
  const {
    accounts, transactions, obligations, forecastRows, showForm, title, amount, currency, dueOn, accountId,
    onToggleForm, onCloseForm, onSubmit, onTitleChange, onAmountChange, onCurrencyChange, onDueOnChange, onAccountChange,
    onUpdateInstallment, onReconcileInstallmentPayment, onUnreconcileInstallmentPayment, onUpdateObligation, onDeleteObligation, onSaveTransaction, onArchiveAccount, onUnarchiveAccount
  } = props
  const [cardStatements, setCardStatements] = useState<CardStatementRecord[]>([])
  const [installmentMatchMessage, setInstallmentMatchMessage] = useState('')
  useEffect(() => {
    let active = true
    void cardStatementRepository.findAll().then(rows => { if (active) setCardStatements(rows) })
    return () => { active = false }
  }, [])
  const matchedInstallmentPayments = useMemo(() => {
    const ids = new Set(transactions.flatMap(item => item.installmentPlan?.installments ?? []).flatMap(part => part.payments ?? []).map(payment => payment.transactionId))
    return transactions.filter(item => ids.has(item.id) && item.kind === 'transfer')
  }, [transactions])
  const cardStatementDues = useMemo(() => cardStatements.flatMap(statement => {
    const remaining = getCardStatementMinimumDueRemainingMinorUnits(statement)
    return remaining > 0 ? [{ statement, remaining }] : []
  }).sort((a, b) => a.statement.paymentDueDate.localeCompare(b.statement.paymentDueDate)), [cardStatements])

  return <>
    <div className="section-heading section-heading-top"><div><h2>Yaklaşan ödemeler</h2><p>Ödemelerini kaydet; bu tutarlar serbest bakiyenden ayrılsın.</p></div><button className="primary-button" onClick={onToggleForm}><CreditCard size={16} /> Ödeme ekle</button></div>
    <AccountMaintenancePanel sections={['card-payments']} accounts={accounts} transactions={transactions} onSave={onSaveTransaction} onArchive={onArchiveAccount} onUnarchive={onUnarchiveAccount} onCreateRecurring={async (_suggestion: SubscriptionSuggestion) => {}} />
    <div className="budget-note">Bekleyen ödemeler para birimi bazında ayrılır. Ödeme yaptığında “Ödendi” olarak işaretle ve gerçek hesap hareketini ayrıca işlem olarak kaydet.</div>
    {showForm && <form className="entry-form" onSubmit={onSubmit}>
      <div className="form-heading"><div><h3>Yeni ödeme</h3><p>Fatura, kira, taksit veya başka bir yükümlülük.</p></div><button type="button" className="icon-button" onClick={onCloseForm}><X size={17} /></button></div>
      <label>Ödeme adı<input value={title} onChange={event => onTitleChange(event.target.value)} placeholder="Örn. Aralık kira" maxLength={80} required /></label>
      <div className="form-row"><label>Tutar<input inputMode="decimal" value={amount} onChange={event => onAmountChange(event.target.value)} placeholder="Örn. 12.500,00" required /></label><label>Para birimi<select value={currency} onChange={event => onCurrencyChange(event.target.value as CurrencyCode)}><option value="TRY">TRY</option><option value="USD">USD</option><option value="EUR">EUR</option></select></label></div>
      <div className="form-row"><label>Son ödeme tarihi<input type="date" value={dueOn} onChange={event => onDueOnChange(event.target.value)} required /></label><label>İlgili hesap<select value={accountId} onChange={event => onAccountChange(event.target.value)}><option value="">Belirtilmedi</option>{accounts.filter(account => account.archivedAt == null && account.openingBalance.currency === currency).map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label></div>
      <div className="form-actions"><button type="button" className="secondary-button" onClick={onCloseForm}>Vazgeç</button><button className="primary-button" type="submit">Ödemeyi kaydet</button></div>
    </form>}

    <details className="advanced-planning-section"><summary>Ekstre ve taksit mutabakatı <span>Detaylı kaynak kayıtları</span></summary>
    {cardStatementDues.length > 0 && <>
      <div className="section-heading"><div><h2>Kredi kartı ekstre ödemeleri</h2><p>Bankanın bildirdiği gerçek asgari tutarlar ve kalan ödemeler.</p></div></div>
      <div className="budget-note">Bunlar kaydettiğin banka ekstrelerinden hesaplanır. Eşleştirdiğin kart geri ödemeleri asgari tutardan düşülür. Bu satırlar bilgilendirme amaçlıdır; ayrıca yükümlülük veya bakiye rezervi oluşturmaz.</div>
      <div className="panel-card obligation-list">{cardStatementDues.map(({ statement, remaining }) => {
        const dueLabel = localDateString() > statement.paymentDueDate ? 'Gecikmiş' : 'Son ödeme'
        return <article className="obligation-row" key={statement.id}>
          <div className="obligation-date"><b>{new Intl.DateTimeFormat('tr-TR', { day: '2-digit' }).format(new Date(statement.paymentDueDate + 'T12:00:00'))}</b><small>{new Intl.DateTimeFormat('tr-TR', { month: 'short' }).format(new Date(statement.paymentDueDate + 'T12:00:00'))}</small></div>
          <div className="obligation-info"><b>{accounts.find(account => account.id === statement.accountId)?.name ?? 'Kredi kartı'} · Asgari ödeme</b><span>{dueLabel} {statement.paymentDueDate} · {statement.closingDate} ekstresi</span></div>
          <strong>{formatMoney(createMoney(remaining, statement.currency))}</strong>
          <span className="recurring-status">Ekstre</span>
        </article>
      })}</div>
    </>}
    {forecastRows.some(row => row.kind === 'expense') && <>
      <div className="section-heading"><div><h2>Beklenen giderler</h2><p>Önümüzdeki 90 günde planlanan giderler.</p></div></div>
      <div className="budget-note">Bunlar tahmindir; henüz gerçek ödeme veya ek rezerv değildir. Tek seferlik ve düzenli gider planları burada görünür. Vadesi geldiğinde Tekrarlayanlar ekranından onaylayarak gerçek işleme dönüştürebilirsin.</div>
      <div className="panel-card obligation-list">{forecastRows.filter(row => row.kind === 'expense').map((row, index) => <article className="obligation-row" key={row.templateId + '-' + row.dueOn + '-' + index}>
        <div className="obligation-date"><b>{new Intl.DateTimeFormat('tr-TR', { day: '2-digit' }).format(new Date(row.dueOn + 'T12:00:00'))}</b><small>{new Intl.DateTimeFormat('tr-TR', { month: 'short' }).format(new Date(row.dueOn + 'T12:00:00'))}</small></div>
        <div className="obligation-info"><b>{row.title}</b><span>{row.frequency === 'once' ? 'Tek seferlik gider tahmini' : 'Düzenli gider tahmini'} · {accounts.find(account => account.id === row.accountId)?.name ?? 'Hesap belirtilmedi'} · {row.dueOn}</span></div>
        <strong>{formatMoney(row.amount)}</strong><span className="recurring-status">Tahmin</span>
      </article>)}</div>
    </>}
    {forecastRows.some(row => row.kind === 'income') && <>
      <div className="section-heading"><div><h2>Beklenen gelirler</h2><p>Önümüzdeki 90 günde gelmesini planladığın tutarlar.</p></div></div>
      <div className="budget-note">Bunlar gerçekleşmiş gelir değildir. Hesap bakiyeni veya bu ayın gerçekleşmiş gelir toplamını artırmaz; yalnızca nakit akışı senaryosunda ve bilinen sonraki gelir tarihine göre günlük harcama tahmininde dikkate alınır.</div>
      <div className="panel-card obligation-list">{forecastRows.filter(row => row.kind === 'income').map((row, index) => <article className="obligation-row" key={row.templateId + '-' + row.dueOn + '-' + index}>
        <div className="obligation-date"><b>{new Intl.DateTimeFormat('tr-TR', { day: '2-digit' }).format(new Date(row.dueOn + 'T12:00:00'))}</b><small>{new Intl.DateTimeFormat('tr-TR', { month: 'short' }).format(new Date(row.dueOn + 'T12:00:00'))}</small></div>
        <div className="obligation-info"><b>{row.title}</b><span>{row.frequency === 'once' ? 'Tek seferlik gelir tahmini' : 'Düzenli gelir tahmini'} · {accounts.find(account => account.id === row.accountId)?.name ?? 'Hesap belirtilmedi'} · {row.dueOn}</span></div>
        <strong className="amount-positive">+{formatMoney(row.amount)}</strong><span className="recurring-status">Beklenen</span>
      </article>)}</div>
    </>}
    {transactions.some(item => item.installmentPlan) && <>
      <div className="section-heading"><div><h2>Kart geri ödemelerini taksitlerle eşleştir</h2><p>Gerçek banka → kart transferlerini vadesi gelen taksitlere dağıt.</p></div></div>
      <div className="budget-note">Eşleştirme mevcut transferi kanıt olarak kullanır; yeni işlem oluşturmaz ve kart bakiyesini değiştirmez. Ekstre mutabakatı ayrı görünüm olarak kalır; iki yerde görünmesi ödeme tutarını iki kez saymaz.</div>
      <div className="panel-card obligation-list">{transactions.filter(item => item.deleted_at === null && item.kind === 'transfer' && item.destinationAccountId && accounts.some(account => account.id === item.destinationAccountId && account.type === 'credit') && transactions.some(purchase => purchase.deleted_at === null && purchase.kind === 'expense' && purchase.accountId === item.destinationAccountId && purchase.installmentPlan?.installments.some(part => part.dueOn <= localDateString(new Date(item.occurredAt)) && part.status === 'pending'))).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)).map(payment => <article className="obligation-row" key={'installment-payment-' + payment.id}>
        <div className="obligation-info"><b>{payment.title}</b><span>{localDateString(new Date(payment.occurredAt))} · {accounts.find(account => account.id === payment.destinationAccountId)?.name ?? 'Kredi kartı'}</span></div>
        <strong>{formatMoney(payment.amount)}</strong>
        <button className="secondary-button" onClick={() => { void (async () => { try { const result = await onReconcileInstallmentPayment(payment); setInstallmentMatchMessage(result.allocatedMinorUnits > 0 ? formatMoney(createMoney(result.allocatedMinorUnits, payment.amount.currency)) + ' tutar ' + result.installmentCount + ' taksit parçasına eşleştirildi.' : 'Bu transfer için eşleştirilecek vadesi gelmiş taksit bulunamadı veya tutarın tamamı daha önce eşleştirildi.') } catch (cause) { setInstallmentMatchMessage(cause instanceof Error ? cause.message : 'Taksit mutabakatı yapılamadı.') } })() }}>Taksitleri eşleştir</button>
      </article>)}</div>
      {matchedInstallmentPayments.length > 0 && <div className="panel-card obligation-list">{matchedInstallmentPayments.map(payment => <article className="obligation-row" key={'matched-installment-' + payment.id}>
        <div className="obligation-info"><b>{payment.title}</b><span>{localDateString(new Date(payment.occurredAt))} · Taksit eşleştirmesi</span></div>
        <strong>{formatMoney(payment.amount)}</strong>
        <button className="subtle-button" onClick={() => { void (async () => { try { const count = await onUnreconcileInstallmentPayment(payment); setInstallmentMatchMessage(count > 0 ? 'Bu transferin taksit eşleştirmesi kaldırıldı; transfer defterde korundu.' : 'Kaldırılacak eşleştirme bulunamadı.') } catch (cause) { setInstallmentMatchMessage(cause instanceof Error ? cause.message : 'Taksit eşleştirmesi kaldırılamadı.') } })() }}>Eşleşmeyi kaldır</button>
      </article>)}</div>}
      {installmentMatchMessage && <p className="field-hint" role="status">{installmentMatchMessage}</p>}
      <div className="section-heading"><div><h2>Taksit takvimi</h2><p>Kart alışverişlerinin gelecek ödeme parçaları.</p></div></div>
      <div className="budget-note">Satın alma tutarı kart borcuna zaten tam olarak yansıtılmıştır. Ödemeyi yaptığında banka hesabından karta transfer kaydet.</div>
      <div className="panel-card obligation-list">{transactions.filter(item => item.installmentPlan).flatMap(transaction => transaction.installmentPlan!.installments.map((part, index) => ({ transaction, part, index }))).sort((a, b) => a.part.dueOn.localeCompare(b.part.dueOn)).map(({ transaction, part, index }) => <article className="obligation-row" key={transaction.id + '-' + index}>
        <div className="obligation-date"><b>{index + 1}</b><small>/{transaction.installmentPlan!.count}</small></div>
        <div className="obligation-info"><b>{transaction.title}</b><span>{part.dueOn} · {part.status === 'paid' ? 'Ödendi' : (part.payments?.length ? 'Kısmi ödendi' : 'Bekliyor')}{part.payments?.length ? ' · Eşleşen ' + formatMoney(createMoney(getInstallmentPaidMinorUnits(part), transaction.amount.currency)) : ''}</span></div>
        <strong>{formatMoney(createMoney(part.amountMinorUnits, transaction.amount.currency))}</strong>
        <button className="delete-button" onClick={() => onUpdateInstallment(transaction, index, part.status === 'paid' ? 'pending' : 'paid')} aria-label={part.status === 'paid' ? 'Bekliyor işaretle' : 'Ödendi işaretle'} title={part.status === 'paid' ? 'Bekliyor' : 'Ödendi'}>{part.status === 'paid' ? '↶' : '✓'}</button>
      </article>)}</div>
    </>}
    </details>
    {obligations.length ? <div className="panel-card obligation-list">{obligations.map(item => <article className="obligation-row" key={item.id}>
      <div className="obligation-date"><b>{new Intl.DateTimeFormat('tr-TR', { day: '2-digit' }).format(new Date(item.dueOn + 'T12:00:00'))}</b><small>{new Intl.DateTimeFormat('tr-TR', { month: 'short' }).format(new Date(item.dueOn + 'T12:00:00'))}</small></div>
      <div className="obligation-info"><b>{item.title}</b><span>{item.status === 'pending' ? 'Bekliyor' : item.status === 'paid' ? 'Ödendi' : 'İptal edildi'} · {item.dueOn}</span></div>
      <strong>{formatMoney(item.amount)}</strong>
      {item.status === 'pending' && <button className="delete-button" onClick={() => onUpdateObligation(item, 'paid')} aria-label={item.title + ' ödendi işaretle'} title="Ödendi">✓</button>}
      {item.status === 'paid' && <button className="delete-button" onClick={() => onUpdateObligation(item, 'pending')} aria-label={item.title + ' bekliyor işaretle'} title="Bekliyor">↶</button>}
      <button className="delete-button" onClick={() => onDeleteObligation(item.id)} aria-label={item.title + ' kaydını sil'}><Trash2 size={15} /></button>
    </article>)}</div> : <div className="empty-state"><div className="empty-icon"><CreditCard size={21} /></div><b>Yaklaşan ödeme yok</b><span>Kira, fatura veya taksitlerini ekleyerek ne kadar paranı ayırman gerektiğini gör.</span></div>}
  </>
}
