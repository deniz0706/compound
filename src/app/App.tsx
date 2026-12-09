import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Bell, ChevronRight, CircleHelp, CreditCard, LayoutDashboard, Plus, Settings2, Wallet, X, Trash2, Pencil } from 'lucide-react'
import { createMoney, formatMoney, getCurrencyFractionDigits, type CurrencyCode } from '../domain/money'
import { newRecordMetadata } from '../domain/record'
import type { FinancialAccount, AccountType } from '../domain/account'
import type { FinancialTransaction, TransactionKind } from '../domain/transaction'
import type { CategoryBudget } from '../domain/budget'
import type { FinancialCategory, CategoryKind } from '../domain/category'
import { IndexedDbAccountRepository } from '../infrastructure/database/account-repository'
import { IndexedDbTransactionRepository } from '../infrastructure/database/transaction-repository'
import { IndexedDbBudgetRepository } from '../infrastructure/database/budget-repository'
import { IndexedDbCategoryRepository } from '../infrastructure/database/category-repository'

type Tab = 'overview' | 'transactions' | 'accounts' | 'budgets'
type EntryKind = TransactionKind

const nav: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Genel Bakış', icon: LayoutDashboard },
  { id: 'transactions', label: 'İşlemler', icon: ArrowLeftRight },
  { id: 'accounts', label: 'Hesaplar', icon: Wallet },
  { id: 'budgets', label: 'Bütçe', icon: CreditCard }
]

const accountTypes: { value: AccountType; label: string }[] = [
  { value: 'cash', label: 'Nakit' },
  { value: 'bank', label: 'Banka hesabı' },
  { value: 'savings', label: 'Birikim' },
  { value: 'investment', label: 'Yatırım' }
]

const accountRepo = new IndexedDbAccountRepository()
const transactionRepo = new IndexedDbTransactionRepository()
const budgetRepo = new IndexedDbBudgetRepository()
const categoryRepo = new IndexedDbCategoryRepository()

const expenseCategories = ['Market', 'Ulaşım', 'Konut', 'Faturalar', 'Sağlık', 'Eğitim', 'Yeme içme', 'Eğlence', 'Diğer']

function accountBalance(account: FinancialAccount, transactions: FinancialTransaction[]) {
  return transactions.reduce((balance, transaction) => {
    if (transaction.amount.currency !== account.openingBalance.currency) return balance
    if (transaction.kind === 'transfer') {
      if (transaction.accountId === account.id) return balance - transaction.amount.minorUnits
      if (transaction.destinationAccountId === account.id) return balance + transaction.amount.minorUnits
      return balance
    }
    if (transaction.accountId !== account.id) return balance
    return balance + (transaction.kind === 'income' ? transaction.amount.minorUnits : -transaction.amount.minorUnits)
  }, account.openingBalance.minorUnits)
}

function App() {
  const [tab, setTab] = useState<Tab>('overview')
  const [accounts, setAccounts] = useState<FinancialAccount[]>([])
  const [transactions, setTransactions] = useState<FinancialTransaction[]>([])
  const [budgets, setBudgets] = useState<CategoryBudget[]>([])
  const [customCategories, setCustomCategories] = useState<FinancialCategory[]>([])
  const [showCategoryForm, setShowCategoryForm] = useState(false)
  const [categoryName, setCategoryName] = useState('')
  const [categoryKind, setCategoryKind] = useState<CategoryKind>('expense')
  const [showBudgetForm, setShowBudgetForm] = useState(false)
  const [budgetCategory, setBudgetCategory] = useState(expenseCategories[0])
  const [budgetAmount, setBudgetAmount] = useState('')
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null)
  const [showAccountForm, setShowAccountForm] = useState(false)
  const [showTransactionForm, setShowTransactionForm] = useState(false)
  const [entryKind, setEntryKind] = useState<EntryKind>('expense')
  const [accountName, setAccountName] = useState('')
  const [accountType, setAccountType] = useState<AccountType>('bank')
  const [accountOpening, setAccountOpening] = useState('0')
  const [accountCurrency, setAccountCurrency] = useState<CurrencyCode>('TRY')
  const [entryTitle, setEntryTitle] = useState('')
  const [entryAmount, setEntryAmount] = useState('')
  const [entryAccount, setEntryAccount] = useState('')
  const [entryDestination, setEntryDestination] = useState('')
  const [editingTransactionId, setEditingTransactionId] = useState<string | null>(null)
  const [transactionSearch, setTransactionSearch] = useState('')
  const [transactionKindFilter, setTransactionKindFilter] = useState<'all' | TransactionKind>('all')
  const [transactionAccountFilter, setTransactionAccountFilter] = useState('all')
  const [entryCategory, setEntryCategory] = useState('')
  const [entryDate, setEntryDate] = useState(new Date().toISOString().slice(0, 10))
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const reload = useCallback(async () => {
    try {
      const [nextAccounts, nextTransactions, nextBudgets, nextCategories] = await Promise.all([
        accountRepo.findActive(),
        transactionRepo.findActive(),
        budgetRepo.findActive(),
        categoryRepo.findActive()
      ])
      setAccounts(nextAccounts)
      setTransactions(nextTransactions)
      setBudgets(nextBudgets)
      setCustomCategories(nextCategories)
    } catch {
      setError('Yerel veriler okunamadı. Tarayıcı depolama iznini kontrol et.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void reload() }, [reload])

  const tryAccounts = accounts.filter(account => account.openingBalance.currency === 'TRY')
  const totalAssets = tryAccounts.reduce((sum, account) => sum + accountBalance(account, transactions), 0)
  const monthPrefix = new Date().toISOString().slice(0, 7)
  const monthTransactions = transactions.filter(transaction => transaction.occurredAt.slice(0, 7) === monthPrefix && transaction.amount.currency === 'TRY')
  const monthIncome = monthTransactions.filter(item => item.kind === 'income').reduce((sum, item) => sum + item.amount.minorUnits, 0)
  const monthExpense = monthTransactions.filter(item => item.kind === 'expense').reduce((sum, item) => sum + item.amount.minorUnits, 0)
  const recent = useMemo(() => transactions.slice(0, 5), [transactions])
  const filteredTransactions = useMemo(() => {
    const query = transactionSearch.trim().toLocaleLowerCase('tr-TR')
    return transactions.filter(item => {
      const matchesSearch = !query || item.title.toLocaleLowerCase('tr-TR').includes(query) || (item.categoryId ?? '').toLocaleLowerCase('tr-TR').includes(query) || (accounts.find(account => account.id === item.accountId)?.name ?? '').toLocaleLowerCase('tr-TR').includes(query)
      const matchesKind = transactionKindFilter === 'all' || item.kind === transactionKindFilter
      const matchesAccount = transactionAccountFilter === 'all' || item.accountId === transactionAccountFilter || item.destinationAccountId === transactionAccountFilter
      return matchesSearch && matchesKind && matchesAccount
    })
  }, [transactions, accounts, transactionSearch, transactionKindFilter, transactionAccountFilter])
  const today = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' }).format(new Date()).toLocaleUpperCase('tr-TR')

  async function saveAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      const parsed = Number(accountOpening.replace(',', '.'))
      if (!Number.isFinite(parsed) || parsed < 0) throw new Error('Açılış bakiyesi geçerli bir sayı olmalı.')
      const digits = getCurrencyFractionDigits(accountCurrency)
      const minorUnits = Math.round(parsed * (10 ** digits))
      const account: FinancialAccount = {
        ...newRecordMetadata(),
        name: accountName.trim(),
        type: accountType,
        openingBalance: createMoney(minorUnits, accountCurrency),
        institution: null
      }
      await accountRepo.save(account)
      setAccountName('')
      setAccountOpening('0')
      setShowAccountForm(false)
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Hesap kaydedilemedi.')
    }
  }

  async function saveCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      const name = categoryName.trim()
      const builtIns = categoryKind === 'expense' ? expenseCategories : ['Maaş', 'Serbest gelir', 'Yatırım getirisi', 'Diğer']
      if (builtIns.some(item => item.toLocaleLowerCase('tr-TR') === name.toLocaleLowerCase('tr-TR'))) throw new Error('Bu isim zaten hazır kategoriler arasında bulunuyor.')
      const category: FinancialCategory = { ...newRecordMetadata(), name, kind: categoryKind }
      await categoryRepo.save(category)
      setCategoryName('')
      setShowCategoryForm(false)
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Kategori kaydedilemedi.')
    }
  }

  async function deleteCategory(id: string) {
    const category = customCategories.find(item => item.id === id)
    if (!category) return
    const inUse = transactions.some(item => item.categoryId === category.name) || budgets.some(item => item.categoryId === category.name)
    if (inUse) {
      setError('Bu kategori geçmiş işlemlerde veya bütçelerde kullanılıyor. Veri geçmişini korumak için silinemez.')
      return
    }
    await categoryRepo.softDelete(id)
    await reload()
  }

  async function saveBudget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      const parsed = Number(budgetAmount.replace(',', '.'))
      if (!Number.isFinite(parsed) || parsed <= 0) throw new Error('Bütçe limiti sıfırdan büyük olmalı.')
      const now = new Date()
      const startsOn = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-01'
      const editing = editingBudgetId ? budgets.find(item => item.id === editingBudgetId) : undefined
      const duplicate = budgets.find(item => item.startsOn.slice(0, 7) === monthPrefix && item.categoryId === budgetCategory && item.id !== editingBudgetId)
      if (duplicate && editing) throw new Error('Bu kategori için zaten bir bütçe var. Önce mevcut bütçeyi düzenle.')
      const existing = editing ?? duplicate
      const budget: CategoryBudget = {
        ...(existing ? { ...existing, updated_at: now.toISOString() } : newRecordMetadata(now)),
        categoryId: budgetCategory,
        amount: createMoney(Math.round(parsed * 100), 'TRY'),
        period: 'monthly',
        startsOn
      }
      await budgetRepo.save(budget)
      setBudgetAmount('')
      setEditingBudgetId(null)
      setShowBudgetForm(false)
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Bütçe kaydedilemedi.')
    }
  }

  function editBudget(budget: CategoryBudget) {
    setEditingBudgetId(budget.id)
    setBudgetCategory(budget.categoryId)
    setBudgetAmount(String(budget.amount.minorUnits / 100).replace('.', ','))
    setShowBudgetForm(true)
    setError('')
  }

  async function deleteBudget(id: string) {
    await budgetRepo.softDelete(id)
    await reload()
  }

  async function saveTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      const selected = accounts.find(account => account.id === entryAccount)
      if (!selected) throw new Error('Önce bir hesap seçmelisin.')
      const parsed = Number(entryAmount.replace(',', '.'))
      if (!Number.isFinite(parsed) || parsed <= 0) throw new Error('Tutar sıfırdan büyük olmalı.')
      const digits = getCurrencyFractionDigits(selected.openingBalance.currency)
      const destination = entryKind === 'transfer' ? accounts.find(account => account.id === entryDestination) : null
      if (entryKind === 'transfer' && (!destination || destination.id === selected.id)) throw new Error('Farklı bir hedef hesap seçmelisin.')
      if (destination && destination.openingBalance.currency !== selected.openingBalance.currency) throw new Error('Şimdilik transferlerde iki hesap da aynı para biriminde olmalı.')
      const existing = editingTransactionId ? transactions.find(item => item.id === editingTransactionId) : undefined
      const metadata = existing ? { ...existing, updated_at: new Date().toISOString() } : newRecordMetadata()
      const transaction: FinancialTransaction = {
        ...metadata,
        kind: entryKind as TransactionKind,
        amount: createMoney(Math.round(parsed * (10 ** digits)), selected.openingBalance.currency),
        title: entryTitle.trim(),
        categoryId: entryKind === 'transfer' ? null : entryCategory || null,
        accountId: selected.id,
        destinationAccountId: destination?.id ?? null,
        occurredAt: new Date(entryDate + 'T12:00:00').toISOString(),
        note: null
      }
      await transactionRepo.save(transaction)
      setEntryTitle('')
      setEntryAmount('')
      setEntryDestination('')
      setEntryCategory('')
      setEditingTransactionId(null)
      setShowTransactionForm(false)
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'İşlem kaydedilemedi.')
    }
  }

  function editTransaction(transaction: FinancialTransaction) {
    setEditingTransactionId(transaction.id)
    setEntryKind(transaction.kind)
    setEntryTitle(transaction.title)
    setEntryAmount(String(transaction.amount.minorUnits / (10 ** getCurrencyFractionDigits(transaction.amount.currency))).replace('.', ','))
    setEntryAccount(transaction.accountId)
    setEntryDestination(transaction.destinationAccountId ?? '')
    setEntryCategory(transaction.categoryId ?? '')
    setEntryDate(transaction.occurredAt.slice(0, 10))
    setShowTransactionForm(true)
    setShowAccountForm(false)
    setTab('transactions')
    setError('')
  }

  async function deleteTransaction(id: string) {
    await transactionRepo.softDelete(id)
    await reload()
  }

  async function deleteAccount(id: string) {
    const hasTransactions = transactions.some(item => item.accountId === id || item.destinationAccountId === id)
    if (hasTransactions) {
      setError('Bu hesapta işlem bulunduğu için silinemez. Önce işlemleri dışa aktarmalı veya düzeltmelisin.')
      return
    }
    await accountRepo.softDelete(id)
    await reload()
  }

  function openNewTransaction() {
    setEditingTransactionId(null)
    setEntryKind('expense')
    setEntryCategory('')
    setError('')
    setShowTransactionForm(true)
    setShowAccountForm(false)
    if (!entryAccount && accounts[0]) setEntryAccount(accounts[0].id)
    setTab('transactions')
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" onClick={event => { event.preventDefault(); setTab('overview') }} aria-label="COMPOUND ana sayfa">
          <span className="brand-mark">C</span><span>COMPOUND</span>
        </a>
        <div className="side-label">MENÜ</div>
        <nav className="side-nav">
          {nav.map(item => {
            const Icon = item.icon
            return <button key={item.id} className={tab === item.id ? 'nav-item active' : 'nav-item'} onClick={() => { setTab(item.id); setError('') }}><Icon size={18} strokeWidth={1.8} /><span>{item.label}</span></button>
          })}
        </nav>
        <div className="sidebar-bottom">
          <button className="nav-item"><Settings2 size={18} /><span>Ayarlar</span></button>
          <div className="profile-chip"><span className="avatar">L</span><span><b>Yerel profil</b><small>Bu cihazda saklanır</small></span></div>
        </div>
      </aside>

      <section className="main-panel">
        <header className="topbar">
          <div className="mobile-brand"><span className="brand-mark">C</span> COMPOUND</div>
          <div className="breadcrumb">Finansal kontrol <ChevronRight size={14} /><b>{nav.find(item => item.id === tab)?.label}</b></div>
          <div className="top-actions"><button className="icon-button" aria-label="Yardım"><CircleHelp size={18} /></button><button className="icon-button" aria-label="Bildirimler"><Bell size={18} /></button><span className="avatar">L</span></div>
        </header>

        <div className="content">
          <div className="page-heading">
            <div><p className="eyebrow">{today}</p><h1>{tab === 'overview' ? 'Finansal genel bakış' : nav.find(item => item.id === tab)?.label}</h1><p className="subheading">Paranın kontrolü sende. Büyük resim her zaman net.</p></div>
            <button className="primary-button" onClick={openNewTransaction}><Plus size={17} /> Yeni işlem</button>
          </div>

          {error && <div className="error-banner" role="alert">{error}<button onClick={() => setError('')} aria-label="Uyarıyı kapat"><X size={15} /></button></div>}
          {loading ? <div className="panel-card loading-panel">Yerel finans verileri yükleniyor…</div> : null}

          {tab === 'overview' && !loading && <>
            <section className="balance-card">
              <div className="balance-top"><span>TOPLAM VARLIK · TRY HESAPLARI</span><span className="period-pill">Tüm hesaplar <ChevronRight size={13} /></span></div>
              <div className="balance-value">{formatMoney(createMoney(totalAssets, 'TRY'))}</div>
              <div className="balance-foot"><span className="balance-dot" /> {accounts.length ? accounts.length + ' hesap takip ediliyor' : 'Henüz hesap eklenmedi'}</div>
              <div className="balance-decoration decoration-one" /><div className="balance-decoration decoration-two" />
            </section>
            <div className="section-heading"><div><h2>Özet</h2><p>Bu ayki finansal hareketlerin</p></div><span className="text-button">Bu ay</span></div>
            <div className="stat-grid">
              <article className="stat-card"><div className="stat-icon income"><ArrowDownLeft size={18} /></div><span>Gelir</span><strong>{formatMoney(createMoney(monthIncome, 'TRY'))}</strong><small>Bu ay</small></article>
              <article className="stat-card"><div className="stat-icon expense"><ArrowUpRight size={18} /></div><span>Gider</span><strong>{formatMoney(createMoney(monthExpense, 'TRY'))}</strong><small>Bu ay</small></article>
              <article className="stat-card"><div className="stat-icon transfer"><ArrowLeftRight size={18} /></div><span>Net nakit akışı</span><strong>{formatMoney(createMoney(monthIncome - monthExpense, 'TRY'))}</strong><small>Bu ay</small></article>
            </div>
            <div className="lower-grid">
              <section className="panel-card activity-card">
                <div className="panel-title"><div><h2>Son işlemler</h2><p>Kaydettiğin son finansal hareketler</p></div><button className="subtle-button" onClick={() => setTab('transactions')}>Tümünü gör <ChevronRight size={14} /></button></div>
                {recent.length ? <div className="mini-transactions">{recent.map(item => <TransactionRow key={item.id} item={item} accounts={accounts} onDelete={deleteTransaction} onEdit={editTransaction} />)}</div> : <EmptyState icon={<ArrowLeftRight size={21} />} title="Henüz bir hareket yok" detail="İlk gelir veya giderini ekleyerek başlayabilirsin." />}
              </section>
              <section className="panel-card goal-card"><div className="panel-title"><div><h2>Sermaye hedefi</h2><p>Yatırım için oluşturduğun ana havuz</p></div><span className="goal-indicator">—</span></div><div className="goal-visual"><div className="goal-ring"><div><b>₺0</b><small>hedef belirlenmedi</small></div></div></div><div className="goal-caption"><span>Hedefler sonraki aşamada</span><ChevronRight size={15} /></div></section>
            </div>
          </>}

          {tab === 'accounts' && !loading && <>
            <div className="section-heading section-heading-top"><div><h2>Hesapların</h2><p>Nakit, banka ve birikim hesaplarını tek yerde takip et.</p></div><button className="primary-button" onClick={() => { setShowAccountForm(value => !value); setShowTransactionForm(false) }}><Plus size={16} /> Hesap ekle</button></div>
            {showAccountForm && <form className="entry-form" onSubmit={saveAccount}>
              <div className="form-heading"><div><h3>Yeni hesap</h3><p>Hesabın başlangıç bakiyesini gir.</p></div><button type="button" className="icon-button" onClick={() => setShowAccountForm(false)}><X size={17} /></button></div>
              <label>Hesap adı<input value={accountName} onChange={event => setAccountName(event.target.value)} placeholder="Örn. Ana banka hesabım" required maxLength={50} /></label>
              <div className="form-row"><label>Hesap türü<select value={accountType} onChange={event => setAccountType(event.target.value as AccountType)}>{accountTypes.map(type => <option key={type.value} value={type.value}>{type.label}</option>)}</select></label><label>Para birimi<select value={accountCurrency} onChange={event => setAccountCurrency(event.target.value)}><option value="TRY">TRY · Türk lirası</option><option value="USD">USD · Amerikan doları</option><option value="EUR">EUR · Euro</option></select></label></div>
              <label>Açılış bakiyesi<input inputMode="decimal" value={accountOpening} onChange={event => setAccountOpening(event.target.value)} placeholder="0,00" required /></label>
              <div className="form-actions"><button type="button" className="secondary-button" onClick={() => setShowAccountForm(false)}>Vazgeç</button><button className="primary-button" type="submit">Hesabı kaydet</button></div>
            </form>}
            {accounts.length ? <div className="account-list">{accounts.map(account => <article className="account-item" key={account.id}><div className="account-symbol"><Wallet size={19} /></div><div className="account-info"><b>{account.name}</b><span>{accountTypes.find(type => type.value === account.type)?.label} · Açılış {formatMoney(account.openingBalance)}</span></div><strong>{formatMoney(createMoney(accountBalance(account, transactions), account.openingBalance.currency))}</strong><button className="delete-button" onClick={() => void deleteAccount(account.id)} aria-label={account.name + ' hesabını sil'}><Trash2 size={16} /></button></article>)}</div> : <EmptyState icon={<Wallet size={21} />} title="Henüz hesabın yok" detail="İlk hesabını ekle; mevcut paranı COMPOUND içinde takip etmeye başlayalım." />}
          </>}

          {tab === 'transactions' && !loading && <>
            <div className="section-heading section-heading-top"><div><h2>İşlem geçmişi</h2><p>Gelir ve giderlerini kaydet, nakit akışını izle.</p></div><button className="primary-button" onClick={() => { setEditingTransactionId(null); setEntryKind('expense'); setEntryCategory(''); setShowTransactionForm(value => !value); setShowAccountForm(false) }}><Plus size={16} /> İşlem ekle</button></div>
            {showTransactionForm && <form className="entry-form" onSubmit={saveTransaction}>
              <div className="form-heading"><div><h3>{editingTransactionId ? 'İşlemi düzenle' : 'Yeni işlem'}</h3><p>Finansal hareketini yerel cihazına kaydet.</p></div><button type="button" className="icon-button" onClick={() => setShowTransactionForm(false)}><X size={17} /></button></div>
              <div className="kind-switch"><button type="button" className={entryKind === 'expense' ? 'selected expense-choice' : ''} onClick={() => setEntryKind('expense')}><ArrowUpRight size={16} /> Gider</button><button type="button" className={entryKind === 'income' ? 'selected income-choice' : ''} onClick={() => setEntryKind('income')}><ArrowDownLeft size={16} /> Gelir</button><button type="button" className={entryKind === 'transfer' ? 'selected transfer-choice' : ''} onClick={() => setEntryKind('transfer')}><ArrowLeftRight size={16} /> Transfer</button></div>
              <label>İşlem adı<input value={entryTitle} onChange={event => setEntryTitle(event.target.value)} placeholder={entryKind === 'expense' ? 'Örn. Market alışverişi' : entryKind === 'income' ? 'Örn. Maaş' : 'Örn. Hesaplar arası aktarım'} required maxLength={70} /></label>
              <div className="form-row"><label>Tutar<input inputMode="decimal" value={entryAmount} onChange={event => setEntryAmount(event.target.value)} placeholder="0,00" required /></label><label>Hesap<select value={entryAccount} onChange={event => setEntryAccount(event.target.value)} required><option value="">Hesap seç</option>{accounts.map(account => <option key={account.id} value={account.id}>{account.name} ({account.openingBalance.currency})</option>)}</select></label></div>
              {entryKind !== 'transfer' && <label>Kategori<select value={entryCategory} onChange={event => setEntryCategory(event.target.value)}><option value="">Kategori seçilmedi</option>{(entryKind === 'expense' ? [...expenseCategories, ...customCategories.filter(item => item.kind === 'expense').map(item => item.name)] : ['Maaş','Serbest gelir','Yatırım getirisi','Diğer', ...customCategories.filter(item => item.kind === 'income').map(item => item.name)]).map(category => <option key={category} value={category}>{category}</option>)}</select></label>}
              {entryKind === 'transfer' && <label>Hedef hesap<select value={entryDestination} onChange={event => setEntryDestination(event.target.value)} required><option value="">Hedef hesap seç</option>{accounts.filter(account => account.id !== entryAccount && account.openingBalance.currency === accounts.find(item => item.id === entryAccount)?.openingBalance.currency).map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>}
              <label>Tarih<input type="date" value={entryDate} onChange={event => setEntryDate(event.target.value)} required /></label>
              {!accounts.length && <p className="form-hint">İşlem kaydetmek için önce Hesaplar bölümünden hesap oluştur.</p>}
              <div className="form-actions"><button type="button" className="secondary-button" onClick={() => setShowTransactionForm(false)}>Vazgeç</button><button className="primary-button" type="submit" disabled={!accounts.length}>{editingTransactionId ? 'Değişiklikleri kaydet' : 'İşlemi kaydet'}</button></div>
            </form>}
            <section className="category-manager panel-card">
              <div className="panel-title"><div><h2>Kategoriler</h2><p>İşlemlerinde kullanacağın özel kategorileri oluştur.</p></div><button className="subtle-button" onClick={() => setShowCategoryForm(value => !value)}><Plus size={14} /> Kategori ekle</button></div>
              {showCategoryForm && <form className="category-form" onSubmit={saveCategory}><label>Kategori adı<input value={categoryName} onChange={event => setCategoryName(event.target.value)} placeholder="Örn. Evcil hayvan" maxLength={32} minLength={2} required /></label><label>Tür<select value={categoryKind} onChange={event => setCategoryKind(event.target.value as CategoryKind)}><option value="expense">Gider</option><option value="income">Gelir</option></select></label><button className="primary-button" type="submit">Kaydet</button></form>}
              {customCategories.length ? <div className="category-chips">{customCategories.map(category => <span className="category-chip" key={category.id}>{category.name}<small>{category.kind === 'expense' ? 'Gider' : 'Gelir'}</small><button className="delete-button" onClick={() => void deleteCategory(category.id)} aria-label={category.name + ' kategorisini sil'}><X size={13} /></button></span>)}</div> : <p className="category-empty">Henüz özel kategori eklemedin.</p>}
            </section>
            {transactions.length ? <>
              <div className="transaction-filters">
                <label className="search-field"><span>İşlem ara</span><input type="search" value={transactionSearch} onChange={event => setTransactionSearch(event.target.value)} placeholder="İsim, kategori veya hesap..." /></label>
                <label><span>Tür</span><select value={transactionKindFilter} onChange={event => setTransactionKindFilter(event.target.value as 'all' | TransactionKind)}><option value="all">Tüm işlemler</option><option value="income">Gelir</option><option value="expense">Gider</option><option value="transfer">Transfer</option></select></label>
                <label><span>Hesap</span><select value={transactionAccountFilter} onChange={event => setTransactionAccountFilter(event.target.value)}><option value="all">Tüm hesaplar</option>{accounts.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
              </div>
              <div className="panel-card transaction-list">{filteredTransactions.length ? filteredTransactions.map(item => <TransactionRow key={item.id} item={item} accounts={accounts} onDelete={deleteTransaction} onEdit={editTransaction} />) : <EmptyState icon={<ArrowLeftRight size={21} />} title="Eşleşen işlem bulunamadı" detail="Arama veya filtrelerini değiştirerek tekrar dene." />}</div>
              <p className="result-count">{filteredTransactions.length} / {transactions.length} işlem gösteriliyor</p>
            </> : <EmptyState icon={<ArrowLeftRight size={21} />} title="İşlem geçmişin boş" detail="Bir hesap oluşturduktan sonra ilk gelir veya giderini ekleyebilirsin." />}
          </>}

          {tab === 'budgets' && !loading && <>
            <div className="section-heading section-heading-top"><div><h2>Aylık bütçelerin</h2><p>Kategorilere limit koy; harcadığın ve kalan tutarı takip et.</p></div><button className="primary-button" onClick={() => { setEditingBudgetId(null); setBudgetAmount(''); setShowBudgetForm(value => !value) }}><Plus size={16} /> Bütçe ekle</button></div>
            <div className="budget-note">Bütçeler şu an TRY ve takvim ayı bazında çalışır. Harcamalar, işlemlerde seçtiğin kategoriye göre hesaplanır.</div>
            {showBudgetForm && <form className="entry-form" onSubmit={saveBudget}>
              <div className="form-heading"><div><h3>{editingBudgetId ? 'Bütçeyi düzenle' : 'Yeni aylık bütçe'}</h3><p>Bu ay için kategori harcama limiti belirle.</p></div><button type="button" className="icon-button" onClick={() => { setShowBudgetForm(false); setEditingBudgetId(null) }}><X size={17} /></button></div>
              <label>Kategori<select value={budgetCategory} onChange={event => setBudgetCategory(event.target.value)}>{expenseCategories.map(category => <option key={category} value={category}>{category}</option>)}</select></label>
              <label>Aylık limit (TRY)<input inputMode="decimal" value={budgetAmount} onChange={event => setBudgetAmount(event.target.value)} placeholder="Örn. 5.000,00" required /></label>
              <div className="form-actions"><button type="button" className="secondary-button" onClick={() => { setShowBudgetForm(false); setEditingBudgetId(null) }}>Vazgeç</button><button className="primary-button" type="submit">{editingBudgetId ? 'Değişiklikleri kaydet' : 'Bütçeyi kaydet'}</button></div>
            </form>}
            {(() => {
              const monthBudgets = budgets.filter(item => item.startsOn.slice(0, 7) === monthPrefix && item.amount.currency === 'TRY')
              const monthExpenses = transactions.filter(item => item.kind === 'expense' && item.occurredAt.slice(0, 7) === monthPrefix && item.amount.currency === 'TRY')
              const totalLimit = monthBudgets.reduce((sum, item) => sum + item.amount.minorUnits, 0)
              const totalSpent = monthBudgets.reduce((sum, item) => sum + monthExpenses.filter(expense => expense.categoryId === item.categoryId).reduce((subtotal, expense) => subtotal + expense.amount.minorUnits, 0), 0)
              return <>
                {monthBudgets.length > 0 && <div className="budget-summary"><div><span>Toplam limit</span><b>{formatMoney(createMoney(totalLimit, 'TRY'))}</b></div><div><span>Bu kategorilerde harcanan</span><b>{formatMoney(createMoney(totalSpent, 'TRY'))}</b></div><div><span>Kalan</span><b className={totalLimit - totalSpent < 0 ? 'amount-negative' : 'amount-positive'}>{formatMoney(createMoney(totalLimit - totalSpent, 'TRY'))}</b></div></div>}
                {monthBudgets.length ? <div className="budget-list">{monthBudgets.map(budget => {
                  const spent = monthExpenses.filter(item => item.categoryId === budget.categoryId).reduce((sum, item) => sum + item.amount.minorUnits, 0)
                  const remaining = budget.amount.minorUnits - spent
                  const percent = Math.round(spent / budget.amount.minorUnits * 100)
                  return <article className="budget-item" key={budget.id}><div className="budget-item-top"><div><b>{budget.categoryId}</b><span>{formatMoney(createMoney(spent, 'TRY'))} / {formatMoney(budget.amount)}</span></div><strong className={remaining < 0 ? 'amount-negative' : 'amount-positive'}>{remaining < 0 ? 'Limit aşıldı' : formatMoney(createMoney(remaining, 'TRY')) + ' kaldı'}</strong></div><div className="budget-track"><span className={percent > 100 ? 'over' : ''} style={{ width: Math.min(percent, 100) + '%' }} /></div><div className="budget-item-bottom"><span>{percent}% kullanıldı</span><div><button className="delete-button" onClick={() => editBudget(budget)} aria-label={budget.categoryId + ' bütçesini düzenle'}><Pencil size={14} /></button><button className="delete-button" onClick={() => void deleteBudget(budget.id)} aria-label={budget.categoryId + ' bütçesini sil'}><Trash2 size={14} /></button></div></div></article>
                })}</div> : <EmptyState icon={<CreditCard size={21} />} title="Bu ay için bütçe yok" detail="İlk kategori limitini belirle; harcamaların otomatik takip edilsin." />}
              </>
            })()}
          </>}
          <footer>COMPOUND <span>·</span> Kişisel finans, daha büyük bir resim.</footer>
        </div>
      </section>
    </main>
  )
}

function EmptyState({ icon, title, detail }: { icon: ReactNode; title: string; detail: string }) {
  return <div className="empty-state"><div className="empty-icon">{icon}</div><b>{title}</b><span>{detail}</span></div>
}

function TransactionRow({ item, accounts, onDelete, onEdit }: { item: FinancialTransaction; accounts: FinancialAccount[]; onDelete: (id: string) => void; onEdit: (transaction: FinancialTransaction) => void }) {
  const income = item.kind === 'income'
  const transfer = item.kind === 'transfer'
  const account = accounts.find(candidate => candidate.id === item.accountId)
  const destination = accounts.find(candidate => candidate.id === item.destinationAccountId)
  return <div className="transaction-row">
    <div className={'transaction-symbol ' + (transfer ? 'transfer' : income ? 'income' : 'expense')}>{transfer ? <ArrowLeftRight size={17} /> : income ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}</div>
    <div className="transaction-info"><b>{item.title}</b><span>{transfer ? (account?.name ?? 'Hesap') + ' → ' + (destination?.name ?? 'Hedef hesap') : (account?.name ?? 'Hesap')}{item.categoryId ? ' · ' + item.categoryId : ''} · {new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(item.occurredAt))}</span></div>
    <strong className={transfer ? 'amount-transfer' : income ? 'amount-positive' : 'amount-negative'}>{transfer ? '' : income ? '+' : '−'}{formatMoney(item.amount)}</strong>
    <button className="delete-button" onClick={() => onEdit(item)} aria-label={item.title + ' işlemini düzenle'}><Pencil size={14} /></button>
    <button className="delete-button" onClick={() => onDelete(item.id)} aria-label={item.title + ' işlemini sil'}><Trash2 size={15} /></button>
  </div>
}

export default App
