import type { FormEventHandler } from 'react'
import { Plus, Wallet, X, Trash2 } from 'lucide-react'
import { createMoney, formatMoney, type CurrencyCode } from '../../domain/money'
import { calculateAccountBalance, estimateMinimumCardPayment, getNextCardPaymentDate, type FinancialAccount, type AccountType } from '../../domain/account'
import { buildCardStatementHistory, buildLatestCardStatement } from '../../domain/card-statement'
import type { FinancialTransaction } from '../../domain/transaction'
import { AccountMaintenancePanel } from './AccountMaintenancePanel'
import { CardStatementManager } from './CardStatementManager'

const accountTypes: { value: AccountType; label: string }[] = [
  { value: 'cash', label: 'Nakit' },
  { value: 'bank', label: 'Banka hesabı' },
  { value: 'savings', label: 'Birikim' },
  { value: 'investment', label: 'Yatırım' },
  { value: 'credit', label: 'Kredi kartı' }
]

type Props = {
  accounts: FinancialAccount[]
  transactions: FinancialTransaction[]
  showAccountForm: boolean
  onToggleAccountForm: () => void
  onCloseAccountForm: () => void
  onSubmit: FormEventHandler<HTMLFormElement>
  accountName: string
  onAccountNameChange: (value: string) => void
  accountType: AccountType
  onAccountTypeChange: (value: AccountType) => void
  accountCurrency: CurrencyCode
  onAccountCurrencyChange: (value: CurrencyCode) => void
  accountOpening: string
  onAccountOpeningChange: (value: string) => void
  cardClosingDay: string
  onCardClosingDayChange: (value: string) => void
  cardDueDay: string
  onCardDueDayChange: (value: string) => void
  cardMinimumPercent: string
  onCardMinimumPercentChange: (value: string) => void
  onRestore: (id: string) => void
  onArchive: (id: string) => void
  onDeletePermanently: (id: string) => Promise<void>
  onSaveTransaction: (item: FinancialTransaction) => Promise<void>
  onArchiveAccount: (id: string) => Promise<void>
  onUnarchiveAccount: (id: string) => Promise<void>
}

export function AccountsPanel(props: Props) {
  const {
    accounts, transactions, showAccountForm, onToggleAccountForm, onCloseAccountForm, onSubmit,
    accountName, onAccountNameChange, accountType, onAccountTypeChange, accountCurrency,
    onAccountCurrencyChange, accountOpening, onAccountOpeningChange, cardClosingDay,
    onCardClosingDayChange, cardDueDay, onCardDueDayChange, cardMinimumPercent,
    onCardMinimumPercentChange, onRestore, onArchive, onDeletePermanently,
    onSaveTransaction, onArchiveAccount, onUnarchiveAccount
  } = props

  return <>
    <div className="section-heading section-heading-top">
      <div><h2>Hesapların</h2><p>Nakit, banka ve birikim hesaplarını tek yerde takip et.</p></div>
      <button className="primary-button" onClick={onToggleAccountForm}><Plus size={16} /> Hesap ekle</button>
    </div>
    {showAccountForm && <form className="entry-form" onSubmit={onSubmit}>
      <div className="form-heading"><div><h3>Yeni hesap</h3><p>Hesabın başlangıç bakiyesini gir.</p></div><button type="button" className="icon-button" onClick={onCloseAccountForm}><X size={17} /></button></div>
      <label>Hesap adı<input value={accountName} onChange={event => onAccountNameChange(event.target.value)} placeholder="Örn. Ana banka hesabım" required maxLength={50} /></label>
      <div className="form-row">
        <label>Hesap türü<select value={accountType} onChange={event => onAccountTypeChange(event.target.value as AccountType)}>{accountTypes.map(type => <option key={type.value} value={type.value}>{type.label}</option>)}</select></label>
        <label>Para birimi<select value={accountCurrency} onChange={event => onAccountCurrencyChange(event.target.value as CurrencyCode)}><option value="TRY">TRY · Türk lirası</option><option value="USD">USD · Amerikan doları</option><option value="EUR">EUR · Euro</option><option value="XAU">XAU · Gram altın</option></select></label>
      </div>
      <label>{accountType === 'credit' ? 'Mevcut kart borcu' : 'Açılış bakiyesi'}<input inputMode="decimal" value={accountOpening} onChange={event => onAccountOpeningChange(event.target.value)} placeholder="0,00" required /></label>
      {accountType === 'credit' && <>
        <div className="form-row">
          <label>Ekstre kesim günü (1–28)<input type="number" min="1" max="28" value={cardClosingDay} onChange={event => onCardClosingDayChange(event.target.value)} required /></label>
          <label>Son ödeme günü (1–28)<input type="number" min="1" max="28" value={cardDueDay} onChange={event => onCardDueDayChange(event.target.value)} required /></label>
        </div>
        <label>Asgari ödeme oranı (%)<input type="number" min="0.01" max="100" step="0.01" value={cardMinimumPercent} onChange={event => onCardMinimumPercentChange(event.target.value)} required /></label>
        <p className="field-hint">Bu oran tahmin içindir; bankanın ekstrede bildirdiği gerçek asgari tutar esas alınmalı.</p>
      </>}
      <div className="form-actions"><button type="button" className="secondary-button" onClick={onCloseAccountForm}>Vazgeç</button><button className="primary-button" type="submit">Hesabı kaydet</button></div>
    </form>}
    {accounts.length ? <div className="account-list">{accounts.map(account => {
      const balance = calculateAccountBalance(account, transactions)
      const statement = account.type === 'credit' ? buildLatestCardStatement(account, transactions) : null
      const statementHistory = account.type === 'credit' ? buildCardStatementHistory(account, transactions, 6) : []
      return <article className="account-item" key={account.id}>
        <div className="account-symbol"><Wallet size={19} /></div>
        <div className="account-info">
          <b>{account.name}</b>
          <span>{accountTypes.find(type => type.value === account.type)?.label}{account.archivedAt ? ' · ARŞİVLİ' : ''} · {account.type === 'credit' ? `Kesim ${account.statementClosingDay ?? '—'} · Son ödeme ${account.paymentDueDay ?? '—'} (${account.paymentDueDay ? getNextCardPaymentDate(account.paymentDueDay) : 'tarih yok'}) · Asgari %${account.minimumPaymentPercent ?? '—'} · Tahmini asgari ${formatMoney(createMoney(estimateMinimumCardPayment(Math.max(0, balance), account.minimumPaymentPercent) ?? 0, account.openingBalance.currency))}` : 'Açılış'} {formatMoney(account.openingBalance)}</span>
          {statement && <small className="account-statement-summary">Son ekstre ({statement.closingDate}) · {formatMoney(createMoney(statement.statementBalanceMinorUnits, statement.currency))} · Son ödeme {statement.paymentDueDate}</small>}
          {statementHistory.length > 0 && <details className="account-statement-history"><summary>Hesaplanan ekstre geçmişi · {statementHistory.length} dönem</summary>{statementHistory.map(item => <div className="account-statement-history-row" key={item.closingDate}><span>{item.closingDate}</span><b>{formatMoney(createMoney(item.statementBalanceMinorUnits, item.currency))}</b><small>Asgari tahmin {item.minimumPaymentMinorUnits === null ? '—' : formatMoney(createMoney(item.minimumPaymentMinorUnits, item.currency))} · Son ödeme {item.paymentDueDate}</small></div>)}</details>}
          {account.type === 'credit' && <CardStatementManager account={account} transactions={transactions} />}
        </div>
        <strong>{formatMoney(createMoney(Math.abs(balance), account.openingBalance.currency))}{account.type === 'credit' ? <small className="account-debt-label">{balance < 0 ? 'Alacak' : 'Borç'}</small> : null}</strong>
        {account.archivedAt ? <button className="subtle-button" onClick={() => onRestore(account.id)}>Geri yükle</button> : <button className="delete-button" onClick={() => onArchive(account.id)} aria-label={account.name + ' hesabını arşivle'}><Trash2 size={16} /></button>}
      </article>
    })}</div> : <div className="empty-state"><div className="empty-icon"><Wallet size={21} /></div><b>Henüz hesabın yok</b><span>İlk hesabını ekle; mevcut paranı COMPOUND içinde takip etmeye başlayalım.</span></div>}
    <AccountMaintenancePanel
      sections={['reconciliation', 'archive']}
      accounts={accounts}
      transactions={transactions}
      onDeletePermanently={onDeletePermanently}
      onSave={onSaveTransaction}
      onArchive={onArchiveAccount}
      onUnarchive={onUnarchiveAccount}
      onCreateRecurring={async () => {}}
    />
  </>
}
