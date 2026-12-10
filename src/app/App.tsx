import { useEffect, useState, useRef, useMemo, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { buildCategoryLearningMap, matchCategoryRule, normalizeTitle, suggestCategory, type CategoryRule } from '../domain/categorization'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Bell, ChevronRight, CircleHelp, CreditCard, LayoutDashboard, Plus, Settings2, Wallet, X, Trash2, Pencil, Percent, Target, Repeat, TrendingUp, Menu, Coins, PieChart } from 'lucide-react'
import { createMoney, formatMoney, getCurrencyFractionDigits, parseMoneyInput, type CurrencyCode } from '../domain/money'
import { parseExchangeRateInput, type ExchangeRate } from '../domain/exchange-rate'
import { newRecordMetadata } from '../domain/record'
import { simulateCompoundGrowth } from '../domain/compound-growth'
import { calculateAccountBalance, estimateMinimumCardPayment, getNextCardPaymentDate, type FinancialAccount, type AccountType } from '../domain/account'
import { buildLatestCardStatement } from '../domain/card-statement'
import type { FinancialTransaction, TransactionKind } from '../domain/transaction'
import { getDueRecurringOccurrences, type RecurringTransaction, type RecurringFrequency } from '../domain/recurring-transaction'
import { createInstallmentPlan } from '../domain/installment-plan'
import type { CategoryBudget } from '../domain/budget'
import { calculateCapitalGoalProgress, calculateCapitalGoalHistory, calculateRequiredMonthlyContribution, type CapitalGoal, type CapitalGoalKind } from '../domain/capital-goal'
import { calculateIncomeAllocation, type AllocationRule } from '../domain/allocation'
import { SYSTEM_CATEGORIES, type FinancialCategory, type CategoryKind } from '../domain/category'
import { localDateNoonIso, localDateString, localDateTimeString, localMonthKey } from '../domain/date'
import { calculateBudgetSpent } from '../domain/budget'
import { buildFinancialInsights } from '../domain/financial-insights'
import { recommendBudgetsFromHistory, calculateBudgetTrend } from '../domain/financial-planning'
import { paginate } from '../domain/transaction-filters'
import { useLocalReminders } from '../features/notifications/useLocalReminders'
import type { FinancialObligation } from '../domain/obligation'
import { IndexedDbAccountRepository } from '../infrastructure/database/account-repository'
import { IndexedDbTransactionRepository } from '../infrastructure/database/transaction-repository'
import { IndexedDbCategoryRuleRepository } from '../infrastructure/database/category-rule-repository'
import { IndexedDbBudgetRepository } from '../infrastructure/database/budget-repository'
import { useCategories } from '../features/categories/useCategories'
import { CategoryPicker } from '../features/categories/CategoryPicker'
import { CategoryManager } from '../features/categories/CategoryManager'
import { useTransactionFilters } from '../features/transactions/useTransactionFilters'
import { useFinancialData } from '../features/finance/useFinancialData'
import { TransactionRow } from '../features/transactions/TransactionRow'
import { useDashboardMetrics } from '../features/dashboard/useDashboardMetrics'
import { IndexedDbObligationRepository } from '../infrastructure/database/obligation-repository'
import { IndexedDbAllocationRepository } from '../infrastructure/database/allocation-repository'
import { IndexedDbCapitalGoalRepository } from '../infrastructure/database/capital-goal-repository'
import { IndexedDbRecurringTransactionRepository } from '../infrastructure/database/recurring-transaction-repository'
import { IndexedDbExchangeRateRepository } from '../infrastructure/database/exchange-rate-repository'
import { fetchFrankfurterReferenceRates } from '../infrastructure/frankfurter-provider'
import { createCompoundBackup, restoreCompoundBackup, validateCompoundBackup, type CompoundBackup } from '../infrastructure/backup'
import { auditLocalData, type DataAuditReport } from '../infrastructure/data-audit'
import { StatementImportPanel } from '../features/imports/StatementImportPanel'
import { AccountMaintenancePanel } from '../features/accounts/AccountMaintenancePanel'
import { StatisticsPanel } from '../features/statistics/StatisticsPanel'

type Tab = 'overview' | 'transactions' | 'statistics' | 'accounts' | 'exchange' | 'budgets' | 'obligations' | 'recurring' | 'allocation' | 'goals' | 'growth' | 'settings'
type EntryKind = TransactionKind

const nav: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Genel Bakış', icon: LayoutDashboard },
  { id: 'transactions', label: 'İşlemler', icon: ArrowLeftRight },
  { id: 'statistics', label: 'İstatistikler', icon: PieChart },
  { id: 'accounts', label: 'Hesaplar', icon: Wallet },
  { id: 'exchange', label: 'Döviz & Kurlar', icon: Coins },
  { id: 'budgets', label: 'Bütçe', icon: CreditCard },
  { id: 'obligations', label: 'Ödemeler', icon: CreditCard },
  { id: 'recurring', label: 'Tekrarlayanlar', icon: Repeat },
  { id: 'allocation', label: 'Para dağılımı', icon: Percent },
  { id: 'goals', label: 'Sermaye hedefleri', icon: Target },
  { id: 'growth', label: 'Büyüme simülatörü', icon: TrendingUp }
]

const accountTypes: { value: AccountType; label: string }[] = [
  { value: 'cash', label: 'Nakit' },
  { value: 'bank', label: 'Banka hesabı' },
  { value: 'savings', label: 'Birikim' },
  { value: 'investment', label: 'Yatırım' },
  { value: 'credit', label: 'Kredi kartı' }
]

const accountRepo = new IndexedDbAccountRepository()
const transactionRepo = new IndexedDbTransactionRepository()
const categoryRuleRepo = new IndexedDbCategoryRuleRepository()
const budgetRepo = new IndexedDbBudgetRepository()
const obligationRepo = new IndexedDbObligationRepository()
const allocationRepo = new IndexedDbAllocationRepository()
const capitalGoalRepo = new IndexedDbCapitalGoalRepository()
const recurringRepo = new IndexedDbRecurringTransactionRepository()
const exchangeRateRepo = new IndexedDbExchangeRateRepository()

function App() {
  const { categories: customCategories, reloadCategories, saveCategory: persistCategory, archiveCategory: archiveCategoryRecord, mergeCategories } = useCategories()
  const [tab, setTab] = useState<Tab>('overview')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [growthInitial, setGrowthInitial] = useState('100.000')
  const [growthMonthly, setGrowthMonthly] = useState('5.000')
  const [growthRate, setGrowthRate] = useState('10')
  const [growthYears, setGrowthYears] = useState('10')
  const [rateSyncing, setRateSyncing] = useState(false)
  const [rateSyncMessage, setRateSyncMessage] = useState('')
  const [rateBaseCurrency, setRateBaseCurrency] = useState('USD')
  const [rateQuoteCurrency, setRateQuoteCurrency] = useState('TRY')
  const [rateValue, setRateValue] = useState('')
  const [rateEffectiveAt, setRateEffectiveAt] = useState(localDateTimeString())
  const [rateSourceLabel, setRateSourceLabel] = useState('Manuel giriş')
  const [incomeAllocationPrompt, setIncomeAllocationPrompt] = useState<FinancialTransaction | null>(null)
  const [allocationAmount, setAllocationAmount] = useState('')
  const [allocationSourceAccount, setAllocationSourceAccount] = useState('')
  const [allocationEmergencyGoal, setAllocationEmergencyGoal] = useState('')
  const [allocationInvestmentGoal, setAllocationInvestmentGoal] = useState('')
  const [showRecurringForm, setShowRecurringForm] = useState(false)
  const [editingRecurringId, setEditingRecurringId] = useState<string | null>(null)
  const [recurringTitle, setRecurringTitle] = useState('')
  const [recurringAmount, setRecurringAmount] = useState('')
  const [recurringAccount, setRecurringAccount] = useState('')
  const [recurringKind, setRecurringKind] = useState<TransactionKind>('expense')
  const [recurringDestination, setRecurringDestination] = useState('')
  const [recurringAutoPost, setRecurringAutoPost] = useState(false)
  const [recurringCategory, setRecurringCategory] = useState('')
  const [recurringFrequency, setRecurringFrequency] = useState<RecurringFrequency>('monthly')
  const [recurringInterval, setRecurringInterval] = useState('1')
  const [recurringStartDate, setRecurringStartDate] = useState(localDateString())
  const [recurringEndDate, setRecurringEndDate] = useState('')
  const [showGoalForm, setShowGoalForm] = useState(false)
  const [goalName, setGoalName] = useState('')
  const [goalKind, setGoalKind] = useState<CapitalGoalKind>('emergency')
  const [goalTarget, setGoalTarget] = useState('')
  const [goalAccountId, setGoalAccountId] = useState('')
  const [goalTargetDate, setGoalTargetDate] = useState('')
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null)
  const [spendingPercent, setSpendingPercent] = useState('50')
  const [emergencyPercent, setEmergencyPercent] = useState('20')
  const [investmentPercent, setInvestmentPercent] = useState('30')
  const [showObligationForm, setShowObligationForm] = useState(false)
  const [obligationTitle, setObligationTitle] = useState('')
  const [obligationAmount, setObligationAmount] = useState('')
  const [obligationCurrency, setObligationCurrency] = useState<CurrencyCode>('TRY')
  const [obligationDueOn, setObligationDueOn] = useState(localDateString())
  const [obligationAccount, setObligationAccount] = useState('')
  const [showCategoryForm, setShowCategoryForm] = useState(false)
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null)
  const [categoryName, setCategoryName] = useState('')
  const [categoryKind, setCategoryKind] = useState<CategoryKind>('expense')
  const [showBudgetForm, setShowBudgetForm] = useState(false)
  const [budgetCategory, setBudgetCategory] = useState(SYSTEM_CATEGORIES.find(item => item.kind === 'expense')!.id)
  const [budgetIncludeDescendants, setBudgetIncludeDescendants] = useState(false)
  const [categoryParentId, setCategoryParentId] = useState('')
  const [categoryColor, setCategoryColor] = useState('#9299A3')
  const [categoryIcon, setCategoryIcon] = useState('shapes')
  const [budgetAmount, setBudgetAmount] = useState('')
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null)
  const [showAccountForm, setShowAccountForm] = useState(false)
  const [showTransactionForm, setShowTransactionForm] = useState(false)
  const [quickAddMode, setQuickAddMode] = useState(false)
  const autoPostStarted = useRef(false)
  const [categoryRules, setCategoryRules] = useState<CategoryRule[]>([])
  const [retroactiveRule, setRetroactiveRule] = useState<CategoryRule | null>(null)
  const [bulkExpenseCategory, setBulkExpenseCategory] = useState('')
  const [bulkIncomeCategory, setBulkIncomeCategory] = useState('')
  const [entryKind, setEntryKind] = useState<EntryKind>('expense')
  const [accountName, setAccountName] = useState('')
  const [accountType, setAccountType] = useState<AccountType>('bank')
  const [accountOpening, setAccountOpening] = useState('0')
  const [accountCurrency, setAccountCurrency] = useState<CurrencyCode>('TRY')
  const [cardClosingDay, setCardClosingDay] = useState('15')
  const [cardDueDay, setCardDueDay] = useState('25')
  const [cardMinimumPercent, setCardMinimumPercent] = useState('20')
  const [entryTitle, setEntryTitle] = useState('')
  const [entryAmount, setEntryAmount] = useState('')
  const [entryAccount, setEntryAccount] = useState('')
  const [entryDestination, setEntryDestination] = useState('')
  const [editingTransactionId, setEditingTransactionId] = useState<string | null>(null)
  const [transactionSearch, setTransactionSearch] = useState('')
  const [transactionKindFilter, setTransactionKindFilter] = useState<'all' | TransactionKind>('all')
  const [transactionAccountFilter, setTransactionAccountFilter] = useState('all')
  const [transactionFromDate,setTransactionFromDate]=useState('')
  const [transactionToDate,setTransactionToDate]=useState('')
  const [transactionMinAmount,setTransactionMinAmount]=useState('')
  const [transactionMaxAmount,setTransactionMaxAmount]=useState('')
  const [transactionAmountCurrency,setTransactionAmountCurrency]=useState<CurrencyCode>('TRY')
  const [transactionPage,setTransactionPage]=useState(1)
  const [entryCategory, setEntryCategory] = useState('')
  const [entryTags,setEntryTags]=useState('')
  const [entrySplitEnabled,setEntrySplitEnabled]=useState(false)
  const [entrySplitCategory,setEntrySplitCategory]=useState('')
  const [entrySplitAmount,setEntrySplitAmount]=useState('')
  const [entryDate, setEntryDate] = useState(localDateString())
  const [installmentEnabled, setInstallmentEnabled] = useState(false)
  const [installmentCount, setInstallmentCount] = useState('3')
  const [installmentFirstDueOn, setInstallmentFirstDueOn] = useState(localDateString())
  const [error, setError] = useState('')
  const [backupBusy, setBackupBusy] = useState(false)
  const [auditBusy, setAuditBusy] = useState(false)
  const [auditReport, setAuditReport] = useState<DataAuditReport | null>(null)
  const [backupMessage, setBackupMessage] = useState('')
  const [pendingBackup, setPendingBackup] = useState<CompoundBackup | null>(null)
  const [backupFileName, setBackupFileName] = useState('')
  const backupInputRef = useRef<HTMLInputElement>(null)



  async function runDataAudit() {
    setAuditBusy(true)
    try {
      setAuditReport(await auditLocalData())
    } catch (cause) {
      setBackupMessage(cause instanceof Error ? cause.message : 'Veri denetimi tamamlanamadı.')
    } finally {
      setAuditBusy(false)
    }
  }

  async function downloadBackup() {
    setBackupBusy(true)
    setBackupMessage('')
    try {
      const backup = await createCompoundBackup()
      const fileName = 'compound-yedek-' + localDateString() + '.json'
      const json = JSON.stringify(backup, null, 2)
      if (Capacitor.isNativePlatform()) {
        const bytes = new TextEncoder().encode(json)
        let binary = ''
        for (let offset = 0; offset < bytes.length; offset += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
        }
        await Filesystem.writeFile({
          path: fileName,
          data: btoa(binary),
          directory: Directory.Cache,
        })
        const { uri } = await Filesystem.getUri({ path: fileName, directory: Directory.Cache })
        await Share.share({
          title: 'COMPOUND yedeği',
          text: 'JSON yedeğini Dosyalar uygulamasına veya güvenli bir konuma kaydet.',
          files: [uri],
          dialogTitle: 'COMPOUND yedeğini kaydet',
        })
        setBackupMessage('Android paylaşım ekranı açıldı. Dosyalar veya Drive seçerek JSON yedeğini kaydedebilirsin.')
      } else {
        const file = new File([json], fileName, { type: 'application/json' })
        if (typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: 'COMPOUND yedeği',
            text: 'Yedek dosyasını Dosyalar uygulamasına veya güvenli bir konuma kaydet.'
          })
          setBackupMessage('Paylaşım ekranı açıldı. Dosyalar veya Drive seçerek JSON yedeğini kaydedebilirsin.')
        } else {
          const blob = new Blob([json], { type: 'application/json' })
          const url = URL.createObjectURL(blob)
          const link = document.createElement('a')
          link.href = url
          link.download = fileName
          link.style.display = 'none'
          document.body.appendChild(link)
          link.click()
          link.remove()
          window.setTimeout(() => URL.revokeObjectURL(url), 3000)
          setBackupMessage('İndirme başlatıldı. Dosyayı tarayıcının İndirilenler bölümünde bulabilirsin.')
        }
      }
    } catch (cause) {
      if (cause instanceof Error && cause.name === 'AbortError') {
        setBackupMessage('Paylaşım iptal edildi; yedek verilerin değiştirilmedi.')
      } else {
        setBackupMessage(cause instanceof Error ? cause.message : 'Yedek oluşturulamadı.')
      }
    } finally { setBackupBusy(false) }
  }

  async function inspectBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    setPendingBackup(null)
    setBackupFileName('')
    setBackupMessage('')
    if (!file) return
    setBackupBusy(true)
    try {
      const parsed: unknown = JSON.parse(await file.text())
      const validated = validateCompoundBackup(parsed)
      setPendingBackup(validated)
      setBackupFileName(file.name)
      const count = Object.values(validated.data).reduce((sum, rows) => sum + rows.length, 0)
      setBackupMessage('Yedek doğrulandı · ' + count + ' kayıt · ' + new Date(validated.exportedAt).toLocaleString('tr-TR'))
    } catch (cause) {
      setBackupMessage(cause instanceof Error ? cause.message : 'Yedek dosyası okunamadı.')
    } finally {
      setBackupBusy(false)
      event.target.value = ''
    }
  }

  async function applyBackup(mode: 'merge' | 'replace') {
    if (!pendingBackup) return
    if (mode === 'replace' && !window.confirm('Mevcut tüm yerel finans verilerin silinip yedekteki verilerle değiştirilecek. Bu işlem geri alınamaz. Devam etmek istiyor musun?')) return
    setBackupBusy(true)
    setBackupMessage('')
    try {
      const result = await restoreCompoundBackup(pendingBackup, mode)
      setPendingBackup(null)
      setBackupFileName('')
      setBackupMessage(result.imported + ' kayıt başarıyla geri yüklendi.')
      await reload()
    } catch (cause) {
      setBackupMessage(cause instanceof Error ? cause.message : 'Yedek geri yüklenemedi.')
    } finally { setBackupBusy(false) }
  }

  const { accounts, exchangeRates, transactions, budgets, obligations, allocationRule, setAllocationRule, capitalGoals, recurringItems, loading, reload } = useFinancialData(reloadCategories, setError)

  useEffect(() => { void reload() }, [reload])
  useEffect(() => { void categoryRuleRepo.findActive().then(setCategoryRules).catch(() => setError('Kategorilendirme kuralları okunamadı.')) }, [])

  useEffect(() => {
    if (loading || autoPostStarted.current) return
    autoPostStarted.current = true
    void processAutoPostRecurring()
  }, [loading])

  useEffect(() => {
    if (!allocationRule) return
    setSpendingPercent((allocationRule.spendingBasisPoints / 100).toString())
    setEmergencyPercent((allocationRule.emergencyBasisPoints / 100).toString())
    setInvestmentPercent((allocationRule.investmentBasisPoints / 100).toString())
  }, [allocationRule])

  const {
    consolidatedNetWorth, netWorth, totalCardDebt, tryPosition, spendablePositions,
    monthPrefix, monthIncome, monthExpense, monthSavingsRate,
    netWorthHistory, forecastRows, forecastTotals, cashflowForecast, dailySpendable
  } = useDashboardMetrics(accounts, transactions, exchangeRates, obligations, recurringItems)
  const financialInsights = useMemo(() => buildFinancialInsights({
    spendablePositions,
    cashflowForecast,
    budgets,
    categories: customCategories,
    transactions,
    monthIncome,
    monthExpense,
    savingsRate: monthSavingsRate,
    missingCurrencies: consolidatedNetWorth.missingCurrencies,
    staleCurrencies: consolidatedNetWorth.staleCurrencies
  }), [spendablePositions, cashflowForecast, budgets, customCategories, transactions, monthIncome, monthExpense, monthSavingsRate, consolidatedNetWorth.missingCurrencies, consolidatedNetWorth.staleCurrencies])
  const budgetNotificationWarnings = useMemo(() => budgets.filter(budget=>budget.startsOn.slice(0,7)===localMonthKey()&&budget.amount.currency==='TRY').flatMap(budget=>{
    const spent=calculateBudgetSpent(budget,customCategories,transactions.filter(item=>item.kind==='expense'&&localMonthKey(new Date(item.occurredAt))===localMonthKey()&&item.amount.currency==='TRY'))
    return spent>=Math.ceil(budget.amount.minorUnits*.8)?[(customCategories.find(category=>category.id===budget.categoryId)?.name??'Kategori')+' bütçesi %'+Math.round(spent/budget.amount.minorUnits*100)+' kullanıldı.']:[] 
  }),[budgets,customCategories,transactions])
  const notificationReminders = useMemo(() => {
    const todayKey=localDateString()
    const through = localDateString(new Date(Date.now()+30*86400000))
    const due=cashflowForecast.flatMap(forecast=>forecast.events.filter(event=>event.direction==='out'&&event.date>=todayKey&&event.date<=through).map(event=>({id:event.source+':'+event.date+':'+event.title+':'+(event.accountId??''),title:'Yaklaşan ödeme',body:event.title+' · '+formatMoney(createMoney(event.amountMinorUnits,event.currency)),date:event.date,kind:'due' as const})))
    const budget=budgetNotificationWarnings.map((body,index)=>({id:'budget:'+localMonthKey()+':'+index,title:'Bütçe uyarısı',body,date:todayKey,kind:'budget' as const}))
    const now=new Date()
    const backupDate=localDateString(new Date(now.getFullYear(),now.getMonth()+1,1,10))
    return [...due,...budget,{id:'backup:'+backupDate,title:'Yedek hatırlatması',body:'Finansal verilerinin güncel bir yedeğini almayı unutma.',date:backupDate,kind:'backup' as const}]
  },[cashflowForecast,budgetNotificationWarnings])
  const {enabled:localRemindersEnabled,status:localReminderStatus,enable:enableLocalReminders,disable:disableLocalReminders,inAppReminders}=useLocalReminders(notificationReminders,budgetNotificationWarnings)
  const today = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' }).format(new Date()).toLocaleUpperCase('tr-TR')
  const learnedCategoryMap = buildCategoryLearningMap(transactions)
  let entryAmountMinorUnits: number | undefined
  try {
    const selectedEntryAccount = accounts.find(item => item.id === entryAccount)
    if (selectedEntryAccount && entryAmount.trim()) entryAmountMinorUnits = parseMoneyInput(entryAmount, selectedEntryAccount.openingBalance.currency).minorUnits
  } catch { /* Incomplete amount input does not block title-based rules. */ }
  const ruleSuggestion = entryKind === 'transfer' ? null : matchCategoryRule(entryTitle, { kind: entryKind, accountId: entryAccount, amountMinorUnits: entryAmountMinorUnits }, categoryRules)
  const categorySuggestion = ruleSuggestion ?? (entryKind === 'transfer' ? null : suggestCategory(entryTitle, { kind: entryKind, accountId: entryAccount }, learnedCategoryMap))
  useEffect(() => {
    if (ruleSuggestion && !entryCategory && !editingTransactionId) setEntryCategory(ruleSuggestion.categoryId)
  }, [ruleSuggestion?.categoryId, entryCategory, editingTransactionId])
  const retroactiveMatches = retroactiveRule ? transactions.filter(item => item.kind === retroactiveRule.kind && item.categoryId === null && matchCategoryRule(item.title, { kind: item.kind, accountId: item.accountId, amountMinorUnits: item.amount.minorUnits }, [retroactiveRule]) !== null) : []
  const unassignedExpenses = transactions.filter(item => item.kind === 'expense' && item.categoryId === null)
  const unassignedIncomes = transactions.filter(item => item.kind === 'income' && item.categoryId === null)
  const recentTitles = [...new Set(transactions.map(item => item.title.trim()).filter(Boolean))].slice(0, 20)
  const dueRecurringItems = recurringItems.filter(item => item.status === 'active' && item.nextDueOn <= localDateString())

  async function deleteExchangeRate(id: string) {
    await exchangeRateRepo.softDelete(id)
    await reload()
  }

  async function syncReferenceRates() {
    if (rateSyncing) return
    setRateSyncing(true)
    setRateSyncMessage('')
    setError('')
    try {
      const currencies = [...new Set(['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD', ...accounts.map(account => account.openingBalance.currency)])]
      const rates = await fetchFrankfurterReferenceRates('TRY', currencies)
      await exchangeRateRepo.saveProviderSnapshot(rates)
      const observationDate = rates.reduce((latest, rate) => rate.effectiveAt > latest ? rate.effectiveAt : latest, rates[0].effectiveAt)
      setRateSyncMessage(`${rates.length} ECB referans kuru güncellendi. Veri tarihi: ${new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(observationDate))}.`)
      await reload()
    } catch (cause) {
      setRateSyncMessage(cause instanceof Error ? cause.message : 'Referans kurları güncellenemedi.')
    } finally {
      setRateSyncing(false)
    }
  }

  async function saveExchangeRate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      if (rateBaseCurrency === rateQuoteCurrency) throw new Error('Kur için iki farklı para birimi seç.')
      const effectiveDate = new Date(rateEffectiveAt)
      if (!Number.isFinite(effectiveDate.getTime())) throw new Error('Geçerli bir kur tarihi seç.')
      const now = new Date()
      const rate: ExchangeRate = {
        ...newRecordMetadata(now),
        baseCurrency: rateBaseCurrency,
        quoteCurrency: rateQuoteCurrency,
        rateScaled: parseExchangeRateInput(rateValue),
        effectiveAt: effectiveDate.toISOString(),
        source: 'manual',
        sourceLabel: rateSourceLabel.trim() || 'Manuel giriş'
      }
      await exchangeRateRepo.save(rate)
      setRateValue('')
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Kur kaydedilemedi.')
    }
  }

  async function saveAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      const openingBalance = parseMoneyInput(accountOpening, accountCurrency)
      if (openingBalance.minorUnits < 0) throw new Error('Açılış bakiyesi negatif olamaz.')
      const account: FinancialAccount = {
        ...newRecordMetadata(),
        name: accountName.trim(),
        type: accountType,
        openingBalance,
        institution: null,
        ...(accountType === 'credit' ? { statementClosingDay: Number(cardClosingDay), paymentDueDay: Number(cardDueDay), minimumPaymentPercent: Number(cardMinimumPercent) } : {})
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
      const existing = customCategories.find(item => item.id === editingCategoryId)
      const now = new Date()
      const category: FinancialCategory = {
        ...(existing ?? newRecordMetadata(now)),
        name,
        kind: categoryKind,
        parentId: categoryParentId || null,
        color: categoryColor,
        icon: categoryIcon,
        sortOrder: existing?.sortOrder ?? customCategories.filter(item => item.kind === categoryKind).length + 1,
        archivedAt: null,
        isSystem: existing?.isSystem ?? false,
        updated_at: now.toISOString(),
        deleted_at: null
      }
      await persistCategory(category)
      setCategoryParentId('')
      setCategoryColor('#9299A3')
      setCategoryIcon('shapes')
      setCategoryName('')
      setEditingCategoryId(null)
      setShowCategoryForm(false)
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Kategori kaydedilemedi.')
    }
  }

  async function deleteCategory(id: string) {
    try { await archiveCategoryRecord(id); await reload() }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Kategori arşivlenemedi.') }
  }

  function editCategory(category: FinancialCategory) {
    setEditingCategoryId(category.id)
    setCategoryName(category.name)
    setCategoryKind(category.kind)
    setCategoryParentId(category.parentId ?? '')
    setCategoryColor(category.color)
    setCategoryIcon(category.icon)
    setShowCategoryForm(true)
  }

  function toggleCategoryForm() {
    if (showCategoryForm) {
      setShowCategoryForm(false)
      setEditingCategoryId(null)
      setCategoryName('')
      setCategoryParentId('')
      setCategoryColor('#9299A3')
      setCategoryIcon('shapes')
      return
    }
    setEditingCategoryId(null)
    setCategoryName('')
    setCategoryParentId('')
    setCategoryColor('#9299A3')
    setCategoryIcon('shapes')
    setCategoryKind('expense')
    setShowCategoryForm(true)
  }

  async function mergeCategory(id: string) {
    const source = customCategories.find(item => item.id === id)
    if (!source || source.isSystem) return
    const targetName = window.prompt('Birleştirilecek hedef kategori adını yaz')
    if (!targetName) return
    const target = customCategories.find(item => item.kind === source.kind && item.id !== id && item.archivedAt === null && item.name.toLocaleLowerCase('tr-TR') === targetName.trim().toLocaleLowerCase('tr-TR'))
    if (!target) { setError('Aynı türde aktif hedef kategori bulunamadı.'); return }
    if (!window.confirm(source.name + ' kategorisindeki tüm kayıtlar ' + target.name + ' kategorisine taşınacak. Devam edilsin mi?')) return
    try { await mergeCategories(id, target.id); await reload() }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Kategoriler birleştirilemedi.') }
  }



  function editCapitalGoal(goal: CapitalGoal) {
    setEditingGoalId(goal.id)
    setGoalName(goal.name)
    setGoalKind(goal.kind)
    setGoalTarget(formatMoney(goal.target).replace(/[^0-9,.]/g, '').trim())
    setGoalAccountId(goal.accountId)
    setGoalTargetDate(goal.targetDate ?? '')
    setShowGoalForm(true)
  }

  async function saveCapitalGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      const account = accounts.find(item => item.id === goalAccountId)
      if (!account) throw new Error('Önce bir hedef hesabı seç.')
      const existing = capitalGoals.find(item => item.id === editingGoalId)
      const now = new Date()
      const goal: CapitalGoal = {
        ...(existing ?? newRecordMetadata(now)),
        name: goalName.trim(),
        kind: goalKind,
        target: parseMoneyInput(goalTarget, account.openingBalance.currency),
        accountId: account.id,
        targetDate: goalTargetDate || null,
        updated_at: now.toISOString(),
        deleted_at: null
      }
      await capitalGoalRepo.save(goal, accounts)
      setShowGoalForm(false)
      setEditingGoalId(null)
      setGoalName('')
      setGoalTarget('')
      setGoalTargetDate('')
      setGoalAccountId('')
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Sermaye hedefi kaydedilemedi.')
    }
  }

  async function deleteCapitalGoal(id: string) {
    await capitalGoalRepo.softDelete(id)
    await reload()
  }

  async function saveAllocationRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      const spending = Math.round(Number(spendingPercent) * 100)
      const emergency = Math.round(Number(emergencyPercent) * 100)
      const investment = Math.round(Number(investmentPercent) * 100)
      if (![spending, emergency, investment].every(Number.isInteger) || spending < 0 || emergency < 0 || investment < 0 || spending + emergency + investment !== 10000) throw new Error('Yüzdelerin toplamı tam olarak %100 olmalı.')
      const now = new Date()
      const rule: AllocationRule = {
        ...(allocationRule ?? { ...newRecordMetadata(now), id: 'default-try-allocation' }),
        currency: 'TRY', spendingBasisPoints: spending, emergencyBasisPoints: emergency, investmentBasisPoints: investment,
        updated_at: now.toISOString(), deleted_at: null
      }
      await allocationRepo.save(rule)
      setAllocationRule(rule)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Dağılım kuralı kaydedilemedi.') }
  }

  async function applyIncomeAllocationPrompt() {
    const income = incomeAllocationPrompt
    if (!income) return
    try {
      const due = obligations.filter(item => item.status === 'pending' && item.deleted_at === null && item.amount.currency === income.amount.currency && item.dueOn >= localDateString() && item.dueOn.slice(0, 7) === localMonthKey())
      const split = calculateIncomeAllocation(income.amount, due.map(item => item.amount), allocationRule ?? { spendingBasisPoints: 5000, emergencyBasisPoints: 2000, investmentBasisPoints: 3000 })
      const source = accounts.find(item => item.id === income.accountId && item.type !== 'credit')
      if (!source) throw new Error('Gelirin kaydedildiği kaynak hesap artık kullanılamıyor.')
      const transfers: FinancialTransaction[] = []
      if (split.emergency.minorUnits > 0) {
        const goal = capitalGoals.find(item => item.id === allocationEmergencyGoal && item.kind === 'emergency')
        const destination = goal ? accounts.find(item => item.id === goal.accountId && item.type !== 'credit' && item.openingBalance.currency === income.amount.currency) : undefined
        if (!destination) throw new Error('Acil durum payı için geçerli bir hedef hesap seç.')
        transfers.push({ ...newRecordMetadata(), kind: 'transfer', amount: split.emergency, title: 'Gelir dağılımı · Acil durum', categoryId: null, accountId: source.id, destinationAccountId: destination.id, occurredAt: localDateNoonIso(localDateString()), note: 'Gelir sonrası dağılım önerisi kullanıcı onayıyla uygulandı.' })
      }
      if (split.investment.minorUnits > 0) {
        const goal = capitalGoals.find(item => item.id === allocationInvestmentGoal && item.kind === 'investment')
        const destination = goal ? accounts.find(item => item.id === goal.accountId && item.type !== 'credit' && item.openingBalance.currency === income.amount.currency) : undefined
        if (!destination) throw new Error('Yatırım payı için geçerli bir hedef hesap seç.')
        transfers.push({ ...newRecordMetadata(), kind: 'transfer', amount: split.investment, title: 'Gelir dağılımı · Yatırım', categoryId: null, accountId: source.id, destinationAccountId: destination.id, occurredAt: localDateNoonIso(localDateString()), note: 'Gelir sonrası dağılım önerisi kullanıcı onayıyla uygulandı.' })
      }
      if (transfers.some(item => item.destinationAccountId === source.id)) throw new Error('Kaynak hesap hedef hesapla aynı olamaz.')
      if (transfers.length) await transactionRepo.saveTransfers(transfers)
      setIncomeAllocationPrompt(null)
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gelir dağılımı uygulanamadı.')
    }
  }

  async function executeAllocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      const amount = parseMoneyInput(allocationAmount, 'TRY')
      if (amount.minorUnits <= 0) throw new Error('Dağıtılacak tutar sıfırdan büyük olmalı.')
      const source = accounts.find(item => item.id === allocationSourceAccount && item.deleted_at === null)
      if (!source || source.type === 'credit' || source.openingBalance.currency !== 'TRY') throw new Error('Geçerli bir TRY kaynak hesabı seç.')
      const emergencyGoal = capitalGoals.find(item => item.id === allocationEmergencyGoal && item.kind === 'emergency')
      const investmentGoal = capitalGoals.find(item => item.id === allocationInvestmentGoal && item.kind === 'investment')
      const rule = allocationRule ?? { spendingBasisPoints: 5000, emergencyBasisPoints: 2000, investmentBasisPoints: 3000 }
      const split = calculateIncomeAllocation(amount, [], rule)
      const now = new Date()
      const transfers: FinancialTransaction[] = []
      if (split.emergency.minorUnits > 0) {
        if (!emergencyGoal) throw new Error('Acil durum payı için önce bir acil durum sermaye hedefi ve bağlı hesap oluştur.')
        const destination = accounts.find(item => item.id === emergencyGoal.accountId && item.deleted_at === null)
        if (!destination || destination.type === 'credit' || destination.openingBalance.currency !== 'TRY') throw new Error('Acil durum hedefinin TRY hesabı geçerli değil.')
        transfers.push({
          ...newRecordMetadata(now), kind: 'transfer', amount: split.emergency, title: 'Acil durum rezervi aktarımı',
          categoryId: null, accountId: source.id, destinationAccountId: destination.id,
          occurredAt: now.toISOString(), note: 'Para dağılımı ekranından kullanıcı onayıyla oluşturuldu.'
        })
      }
      if (split.investment.minorUnits > 0) {
        if (!investmentGoal) throw new Error('Yatırım payı için önce bir yatırım sermayesi hedefi ve bağlı hesap oluştur.')
        const destination = accounts.find(item => item.id === investmentGoal.accountId && item.deleted_at === null)
        if (!destination || destination.type === 'credit' || destination.openingBalance.currency !== 'TRY') throw new Error('Yatırım hedefinin TRY hesabı geçerli değil.')
        transfers.push({
          ...newRecordMetadata(now), kind: 'transfer', amount: split.investment, title: 'Yatırım sermayesi aktarımı',
          categoryId: null, accountId: source.id, destinationAccountId: destination.id,
          occurredAt: now.toISOString(), note: 'Para dağılımı ekranından kullanıcı onayıyla oluşturuldu.'
        })
      }
      if (transfers.some(item => item.destinationAccountId === source.id)) throw new Error('Kaynak hesap hedef hesabıyla aynı olamaz.')
      if (transfers.length === 0) throw new Error('Acil durum ve yatırım yüzdeleri sıfır; aktarılacak hedef payı yok.')
      await transactionRepo.saveTransfers(transfers)
      setAllocationAmount('')
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Dağıtım transferleri oluşturulamadı.')
    }
  }

  async function saveBudget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      const parsed = parseMoneyInput(budgetAmount, 'TRY')
      if (parsed.minorUnits <= 0) throw new Error('Bütçe limiti sıfırdan büyük olmalı.')
      const now = new Date()
      const startsOn = localMonthKey(now) + '-01'
      const editing = editingBudgetId ? budgets.find(item => item.id === editingBudgetId) : undefined
      const duplicate = budgets.find(item => item.startsOn.slice(0, 7) === monthPrefix && item.categoryId === budgetCategory && item.id !== editingBudgetId)
      if (duplicate && editing) throw new Error('Bu kategori için zaten bir bütçe var. Önce mevcut bütçeyi düzenle.')
      const existing = editing ?? duplicate
      const budget: CategoryBudget = {
        ...(existing ? { ...existing, updated_at: now.toISOString() } : newRecordMetadata(now)),
        categoryId: budgetCategory,
        amount: parsed,
        period: 'monthly',
        startsOn,
        includeDescendants: budgetIncludeDescendants
      }
      await budgetRepo.save(budget)
      setBudgetAmount('')
      setBudgetIncludeDescendants(false)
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
    setBudgetIncludeDescendants(Boolean(budget.includeDescendants))
    setBudgetAmount(String(budget.amount.minorUnits / 100).replace('.', ','))
    setShowBudgetForm(true)
    setError('')
  }

  async function deleteBudget(id: string) {
    await budgetRepo.softDelete(id)
    await reload()
  }

  async function saveObligation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      const parsed = parseMoneyInput(obligationAmount, obligationCurrency)
      if (parsed.minorUnits <= 0) throw new Error('Ödeme tutarı sıfırdan büyük olmalı.')
      const obligation: FinancialObligation = { ...newRecordMetadata(), title: obligationTitle.trim(), amount: parsed, dueOn: obligationDueOn, accountId: obligationAccount || null, status: 'pending', note: null }
      await obligationRepo.save(obligation)
      setObligationTitle('')
      setObligationAmount('')
      setObligationAccount('')
      setShowObligationForm(false)
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Ödeme kaydedilemedi.')
    }
  }

  async function updateObligationStatus(item: FinancialObligation, status: FinancialObligation['status']) {
    await obligationRepo.save({ ...item, status, updated_at: new Date().toISOString() })
    await reload()
  }

  async function deleteObligation(id: string) {
    await obligationRepo.softDelete(id)
    await reload()
  }

  async function saveRecurring(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('')
    try {
      const selected = accounts.find(account => account.id === recurringAccount)
      if (!selected || (selected.type === 'credit' && recurringKind !== 'expense')) throw new Error('Kredi kartı yalnızca tekrarlayan gider hesabı olabilir.')
      const parsed = parseMoneyInput(recurringAmount, selected.openingBalance.currency)
      if (parsed.minorUnits <= 0) throw new Error('Tutar sıfırdan büyük olmalı.')
      const destination = recurringKind === 'transfer' ? accounts.find(account => account.id === recurringDestination) : null
      if (recurringKind === 'transfer' && (!destination || destination.id === selected.id || destination.type === 'credit' || destination.openingBalance.currency !== parsed.currency)) throw new Error('Transfer için farklı, aynı para biriminde ve kredi kartı olmayan hedef hesap seç.')
      const existing = recurringItems.find(item => item.id === editingRecurringId)
      const start = new Date(recurringStartDate + 'T12:00:00')
      if (Number.isNaN(start.getTime())) throw new Error('Başlangıç tarihi geçersiz.')
      const item: RecurringTransaction = { ...(existing ?? newRecordMetadata()), title: recurringTitle.trim(), kind: recurringKind, amount: parsed, accountId: selected.id, destinationAccountId: destination?.id ?? null, categoryId: recurringKind === 'transfer' ? null : recurringCategory || null, frequency: recurringFrequency, interval: Number(recurringInterval), nextDueOn: existing ? existing.nextDueOn : recurringStartDate, anchorDay: existing ? existing.anchorDay : start.getDate(), anchorMonth: existing ? existing.anchorMonth : start.getMonth() + 1, endDate: recurringEndDate || null, status: existing?.status ?? 'active', autoPost: recurringAutoPost, note: null, updated_at: new Date().toISOString(), deleted_at: null }
      await recurringRepo.save(item); setShowRecurringForm(false); setEditingRecurringId(null); setRecurringTitle(''); setRecurringAmount(''); setRecurringEndDate(''); await reload()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Tekrarlayan kayıt kaydedilemedi.') }
  }
  function editRecurring(item: RecurringTransaction) {
    setEditingRecurringId(item.id); setRecurringTitle(item.title); setRecurringAmount(String(item.amount.minorUnits / (10 ** getCurrencyFractionDigits(item.amount.currency))).replace('.', ',')); setRecurringAccount(item.accountId); setRecurringKind(item.kind); setRecurringDestination(item.destinationAccountId ?? ''); setRecurringAutoPost(Boolean(item.autoPost)); setRecurringCategory(item.categoryId ?? ''); setRecurringFrequency(item.frequency); setRecurringInterval(String(item.interval)); setRecurringStartDate(item.nextDueOn); setRecurringEndDate(item.endDate ?? ''); setShowRecurringForm(true); setError('')
  }
  async function processAutoPostRecurring() {
    const todayDate = localDateString()
    let templates = await recurringRepo.findActive()
    const due = getDueRecurringOccurrences(templates, todayDate, 3)
    const dueTemplateIds = new Set(due.map(item => item.templateId))
    for (const templateId of dueTemplateIds) {
      let current = templates.find(item => item.id === templateId)
      let count = 0
      while (current && current.autoPost && current.status === 'active' && current.nextDueOn <= todayDate && count < 3) {
        const transaction: FinancialTransaction = {
          ...newRecordMetadata(), kind: current.kind, amount: current.amount, title: current.title,
          categoryId: current.kind === 'transfer' ? null : current.categoryId,
          accountId: current.accountId, destinationAccountId: current.destinationAccountId ?? null,
          occurredAt: localDateNoonIso(current.nextDueOn), note: current.note,
          recurringTemplateId: current.id, recurringOccurrenceDate: current.nextDueOn
        }
        try {
          await recurringRepo.recordNextDue(current.id, transaction)
          templates = await recurringRepo.findActive()
          current = templates.find(item => item.id === templateId)
          count += 1
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : 'Otomatik tekrarlayan işlem oluşturulamadı.')
          break
        }
      }
    }
    await reload()
  }

  async function recordRecurring(item: RecurringTransaction) {
    try { const transaction: FinancialTransaction = { ...newRecordMetadata(), kind: item.kind, amount: item.amount, title: item.title, categoryId: item.categoryId, accountId: item.accountId, destinationAccountId: item.destinationAccountId ?? null, occurredAt: localDateNoonIso(item.nextDueOn), note: item.note, recurringTemplateId: item.id, recurringOccurrenceDate: item.nextDueOn }; await recurringRepo.recordNextDue(item.id, transaction); await reload() }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Tekrarlayan işlem oluşturulamadı.') }
  }
  async function skipRecurring(item: RecurringTransaction) { try { await recurringRepo.skipNextDue(item.id); await reload() } catch (cause) { setError(cause instanceof Error ? cause.message : 'Dönem atlanamadı.') } }
  async function toggleRecurring(item: RecurringTransaction) { await recurringRepo.save({ ...item, status: item.status === 'active' ? 'paused' : 'active', updated_at: new Date().toISOString() }); await reload() }
  async function deleteRecurring(id: string) { await recurringRepo.softDelete(id); await reload() }

  async function saveCategoryAutomationRule() {
    if (!entryTitle.trim() || !entryCategory || entryKind === 'transfer') return
    try {
      const rule: CategoryRule = { id: crypto.randomUUID(), pattern: normalizeTitle(entryTitle), matchType: 'contains', kind: entryKind, categoryId: entryCategory, priority: 100, enabled: true, hitCount: 0 }
      await categoryRuleRepo.save(rule)
      setCategoryRules(await categoryRuleRepo.findActive())
      setRetroactiveRule(rule)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Kural kaydedilemedi.') }
  }

  async function applyRetroactiveRule() {
    if (!retroactiveRule || !retroactiveMatches.length) return
    try {
      await transactionRepo.saveMany(retroactiveMatches.map(item => ({ ...item, categoryId: retroactiveRule.categoryId, updated_at: new Date().toISOString() })))
      await categoryRuleRepo.save({ ...retroactiveRule, hitCount: retroactiveRule.hitCount + retroactiveMatches.length })
      setRetroactiveRule(null)
      await reload()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Geçmiş işlemlere kural uygulanamadı.') }
  }

  async function applyBulkCategory(items: FinancialTransaction[], categoryId: string) {
    try {
      const now = new Date().toISOString()
      await transactionRepo.saveMany(items.map(item => ({ ...item, categoryId, updated_at: now })))
      setBulkExpenseCategory('')
      setBulkIncomeCategory('')
      await reload()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Toplu kategorilendirme başarısız.') }
  }

  async function saveTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      const selected = accounts.find(account => account.id === entryAccount)
      if (!selected) throw new Error('Önce bir hesap seçmelisin.')
      const parsed = parseMoneyInput(entryAmount, selected.openingBalance.currency)
      if (parsed.minorUnits <= 0) throw new Error('Tutar sıfırdan büyük olmalı.')
      const destination = entryKind === 'transfer' ? accounts.find(account => account.id === entryDestination) : null
      if (entryKind === 'transfer' && (!destination || destination.id === selected.id)) throw new Error('Farklı bir hedef hesap seçmelisin.')
      if (destination && destination.openingBalance.currency !== selected.openingBalance.currency) throw new Error('Şimdilik transferlerde iki hesap da aynı para biriminde olmalı.')
      const existing = editingTransactionId ? transactions.find(item => item.id === editingTransactionId) : undefined
      const tags=[...new Set(entryTags.split(',').map(tag=>tag.trim()).filter(Boolean))].slice(0,20)
      let splits: FinancialTransaction['splits']
      if(entrySplitEnabled&&entryKind!=='transfer'){
        if(!entrySplitCategory)throw new Error('İkinci kategori seçmelisin.')
        const splitAmount=parseMoneyInput(entrySplitAmount,selected.openingBalance.currency).minorUnits
        if(splitAmount<=0||splitAmount>=parsed.minorUnits)throw new Error('İkinci kategori tutarı toplam işlem tutarından küçük ve sıfırdan büyük olmalı.')
        splits=[{categoryId:entryCategory||null,amountMinorUnits:parsed.minorUnits-splitAmount},{categoryId:entrySplitCategory,amountMinorUnits:splitAmount}]
      }
      const metadata = existing ? { ...existing, updated_at: new Date().toISOString() } : newRecordMetadata()
      const transaction: FinancialTransaction = {
        ...metadata,
        kind: entryKind as TransactionKind,
        amount: parsed,
        title: entryTitle.trim(),
        categoryId: entryKind === 'transfer' ? null : entryCategory || null,
        accountId: selected.id,
        destinationAccountId: destination?.id ?? null,
        occurredAt: localDateNoonIso(entryDate),
        note: null,
        tags,
        ...(splits ? {splits} : existing?.splits ? {splits: undefined} : {}),
        ...(existing?.installmentPlan ? { installmentPlan: existing.installmentPlan } : entryKind === 'expense' && selected.type === 'credit' && installmentEnabled ? { installmentPlan: createInstallmentPlan(parsed.minorUnits, Number(installmentCount), installmentFirstDueOn) } : {})
      }
      await transactionRepo.save(transaction)
      if (ruleSuggestion) {
        const appliedRule = categoryRules.find(rule => rule.categoryId === ruleSuggestion.categoryId && rule.kind === transaction.kind && rule.enabled && normalizeTitle(transaction.title).includes(normalizeTitle(rule.pattern)))
        if (appliedRule) await categoryRuleRepo.save({ ...appliedRule, hitCount: appliedRule.hitCount + 1 })
      }
      if (!existing && transaction.kind === 'income' && transaction.amount.currency === 'TRY' && selected.type !== 'credit') {
        setIncomeAllocationPrompt(transaction)
        setAllocationSourceAccount(selected.id)
      }
      setEntryTitle('')
      setEntryAmount('')
      setEntryDestination('')
      setEntryCategory('')
      setEntryTags('')
      setEntrySplitEnabled(false)
      setEntrySplitCategory('')
      setEntrySplitAmount('')
      setInstallmentEnabled(false)
      setEditingTransactionId(null)
      setShowTransactionForm(false)
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'İşlem kaydedilemedi.')
    }
  }

  function editTransaction(transaction: FinancialTransaction) {
    setEditingTransactionId(transaction.id)
    setQuickAddMode(false)
    setEntryKind(transaction.kind)
    setEntryTitle(transaction.title)
    setEntryAmount(String(transaction.amount.minorUnits / (10 ** getCurrencyFractionDigits(transaction.amount.currency))).replace('.', ','))
    setEntryAccount(transaction.accountId)
    setEntryDestination(transaction.destinationAccountId ?? '')
    setEntryCategory(transaction.splits?.[0]?.categoryId ?? transaction.categoryId ?? '')
    setEntryTags((transaction.tags??[]).join(', '))
    setEntrySplitEnabled(Boolean(transaction.splits?.length))
    setEntrySplitCategory(transaction.splits?.[1]?.categoryId ?? '')
    setEntrySplitAmount(transaction.splits?.[1] ? String(transaction.splits[1].amountMinorUnits/(10**getCurrencyFractionDigits(transaction.amount.currency))).replace('.',',') : '')
    setEntryDate(localDateString(new Date(transaction.occurredAt)))
    setInstallmentEnabled(Boolean(transaction.installmentPlan))
    if (transaction.installmentPlan) { setInstallmentCount(String(transaction.installmentPlan.count)); setInstallmentFirstDueOn(transaction.installmentPlan.firstDueOn) }
    setShowTransactionForm(true)
    setShowAccountForm(false)
    setTab('transactions')
    setError('')
  }


  async function updateInstallmentStatus(transaction: FinancialTransaction, index: number, status: 'pending' | 'paid') {
    if (!transaction.installmentPlan) return
    const installments = transaction.installmentPlan.installments.map((item, itemIndex) => itemIndex === index ? { ...item, status, paidAt: status === 'paid' ? new Date().toISOString() : null } : item)
    await transactionRepo.save({ ...transaction, installmentPlan: { ...transaction.installmentPlan, installments }, updated_at: new Date().toISOString() })
    await reload()
  }

  async function deleteTransaction(id: string) {
    await transactionRepo.softDelete(id)
    await reload()
  }

  async function deleteAccount(id: string) {
    await accountRepo.archive(id)
    await reload()
  }

  async function permanentlyDeleteAccount(id: string) {
    await accountRepo.deletePermanently(id)
    await reload()
  }

  async function restoreAccount(id: string) {
    await accountRepo.unarchive(id)
    await reload()
  }

  let minimumTransactionMinorUnits: number | null = null
  let maximumTransactionMinorUnits: number | null = null
  try { if(transactionMinAmount.trim()) minimumTransactionMinorUnits=parseMoneyInput(transactionMinAmount,transactionAmountCurrency).minorUnits } catch { /* Incomplete input does not crash the screen. */ }
  try { if(transactionMaxAmount.trim()) maximumTransactionMinorUnits=parseMoneyInput(transactionMaxAmount,transactionAmountCurrency).minorUnits } catch { /* Incomplete input does not crash the screen. */ }
  const { recent, filteredTransactions } = useTransactionFilters(transactions, accounts, customCategories, {
    search: transactionSearch, kind: transactionKindFilter, accountId: transactionAccountFilter,
    fromDate: transactionFromDate || undefined, toDate: transactionToDate || undefined,
    minimumMinorUnits: minimumTransactionMinorUnits, maximumMinorUnits: maximumTransactionMinorUnits, amountCurrency: transactionAmountCurrency
  })
  const transactionPageResult = paginate(filteredTransactions,transactionPage,50)

  function openNewTransaction() {
    const activeAccounts = accounts.filter(account => account.archivedAt == null)
    if (!activeAccounts.length) {
      setTab('accounts')
      setShowAccountForm(true)
      setShowTransactionForm(false)
      setError('İşlem eklemeden önce ilk hesabını oluştur. Açılış bakiyesi mevcut paranı temsil eder.')
      return
    }
    setEditingTransactionId(null)
    setQuickAddMode(false)
    setEntryDate(localDateString())
    setEntryTitle('')
    setEntryAmount('')
    setEntryKind('expense')
    setEntryCategory('')
    setEntryTags('')
    setEntrySplitEnabled(false)
    setEntrySplitCategory('')
    setEntrySplitAmount('')
    setInstallmentEnabled(false)
    setInstallmentCount('3')
    setInstallmentFirstDueOn(localDateString())
    setError('')
    setShowTransactionForm(true)
    setShowAccountForm(false)
    const lastActiveAccount = accounts.find(account => account.id === transactions[0]?.accountId && account.archivedAt == null)
    setEntryAccount(lastActiveAccount?.id ?? activeAccounts[0].id)
    setTab('transactions')
  }

  return (
    <main className="app-shell">
      {mobileMenuOpen && <button className="sidebar-backdrop" aria-label="Menüyü kapat" onClick={() => setMobileMenuOpen(false)} />}
      <aside className={mobileMenuOpen ? "sidebar mobile-open" : "sidebar"}>
        <a className="brand" href="#" onClick={event => { event.preventDefault(); setTab('overview') }} aria-label="COMPOUND ana sayfa">
          <span className="brand-mark">C</span><span>COMPOUND</span>
        </a>
        <div className="side-label">MENÜ</div>
        <nav className="side-nav">
          {nav.map(item => {
            const Icon = item.icon
            return <button key={item.id} title={item.label} aria-label={item.label} className={tab === item.id ? 'nav-item active' : 'nav-item'} onClick={() => { setTab(item.id); setError(''); setMobileMenuOpen(false) }}><Icon size={18} strokeWidth={1.8} /><span>{item.label}</span></button>
          })}
        </nav>
        <div className="sidebar-bottom">
          <button className={tab === "settings" ? "nav-item active" : "nav-item"} onClick={() => { setTab("settings"); setError(""); setMobileMenuOpen(false) }}><Settings2 size={18} /><span>Ayarlar</span></button>
          <div className="profile-chip"><span className="avatar">L</span><span><b>Yerel profil</b><small>Bu cihazda saklanır</small></span></div>
        </div>
      </aside>

      <section className="main-panel">
        <header className="topbar">
          <button className="mobile-menu-toggle" aria-label="Menüyü aç" aria-expanded={mobileMenuOpen} onClick={() => setMobileMenuOpen(value => !value)}><Menu size={21} /></button><div className="mobile-brand"><span className="brand-mark">C</span> COMPOUND</div>
          <div className="breadcrumb">Finansal kontrol <ChevronRight size={14} /><b>{tab === 'settings' ? 'Ayarlar' : nav.find(item => item.id === tab)?.label}</b></div>
          <div className="top-actions"><button className="icon-button" aria-label="Yardım"><CircleHelp size={18} /></button><button className="icon-button" aria-label="Bildirimler"><Bell size={18} /></button><span className="avatar">L</span></div>
        </header>

        <div className="content">
          <div className="page-heading">
            <div><p className="eyebrow">{today}</p><h1>{tab === 'overview' ? 'Finansal genel bakış' : tab === 'settings' ? 'Ayarlar' : nav.find(item => item.id === tab)?.label}</h1><p className="subheading">Paranın kontrolü sende. Büyük resim her zaman net.</p></div>
            {tab === 'overview' && <button className="primary-button" onClick={openNewTransaction}><Plus size={17} /> Yeni işlem</button>}
          </div>

          {error && <div className="error-banner" role="alert">{error}<button onClick={() => setError('')} aria-label="Uyarıyı kapat"><X size={15} /></button></div>}
          {loading ? <div className="panel-card loading-panel">Yerel finans verileri yükleniyor…</div> : null}

          {tab === 'overview' && !loading && <>
            <section className="balance-card">
              <div className="balance-top"><span>NET VARLIK · TÜM PARA BİRİMLERİ · TRY</span><span className="period-pill">Tüm hesaplar <ChevronRight size={13} /></span></div>
              <div className="balance-value">{consolidatedNetWorth.complete ? formatMoney(createMoney(netWorth, 'TRY')) : '—'}</div>
              <div className="balance-foot"><span className="balance-dot" /> {!consolidatedNetWorth.complete ? 'Eksik kur: ' + consolidatedNetWorth.missingCurrencies.join(', ') : consolidatedNetWorth.staleCurrencies.length ? 'Eski kur verisi: ' + consolidatedNetWorth.staleCurrencies.join(', ') + ' · Kurları yenile' : (accounts.length ? accounts.length + ' hesap takip ediliyor' : 'Henüz hesap eklenmedi')}</div>
              <div className="balance-decoration decoration-one" /><div className="balance-decoration decoration-two" />
            </section>
            <div className="section-heading"><div><h2>Özet</h2><p>Bu ayki finansal hareketlerin</p></div><span className="text-button">Bu ay</span></div>
            <div className="stat-grid">
              <article className="stat-card"><div className="stat-icon income"><ArrowDownLeft size={18} /></div><span>Gelir</span><strong>{formatMoney(createMoney(monthIncome, 'TRY'))}</strong><small>Bu ay</small></article>
              <article className="stat-card"><div className="stat-icon expense"><ArrowUpRight size={18} /></div><span>Gider</span><strong>{formatMoney(createMoney(monthExpense, 'TRY'))}</strong><small>Bu ay</small></article>
              <article className="stat-card"><div className="stat-icon transfer"><ArrowLeftRight size={18} /></div><span>Net nakit akışı</span><strong>{formatMoney(createMoney(monthIncome - monthExpense, 'TRY'))}</strong><small>Bu ay</small></article>
              <article className="stat-card"><div className="stat-icon transfer"><Percent size={18} /></div><span>Tasarruf oranı</span><strong>{monthSavingsRate === null ? '—' : '%' + monthSavingsRate.toFixed(1).replace('.', ',')}</strong><small>{monthIncome > 0 ? 'Net akış / gelir' : 'Gelir kaydı gerekli'}</small></article>
            </div>
            <section className="panel-card planning-card assistant-panel">
              <div className="panel-title"><div><h2>COMPOUND ne fark etti?</h2><p>Kayıtlı verilerinden çıkan açıklanabilir uyarılar ve öneriler.</p></div><span className="tool-count">{financialInsights.length} içgörü</span></div>
              {financialInsights.length ? <div className="assistant-insight-list">{financialInsights.map(insight=><article className={'assistant-insight '+insight.severity} key={insight.id}>
                <div className="assistant-insight-heading"><b>{insight.title}</b><span>{insight.severity==='critical'?'Öncelikli':insight.severity==='warning'?'Dikkat':insight.severity==='positive'?'Olumlu':'Bilgi'}</span></div>
                <p>{insight.summary}</p>
                {insight.amountMinorUnits!==undefined&&insight.currency&&<strong className="assistant-insight-amount">{formatMoney(createMoney(insight.amountMinorUnits,insight.currency))}</strong>}
                <details><summary>Neden bunu söylüyor?</summary><p>{insight.reason}</p><p><b>Ne yapabilirsin?</b> {insight.action}</p></details>
              </article>)}</div> : <p className="budget-note">Şu an dikkat gerektiren bir durum görünmüyor. Yeni işlemler ve planlar eklendikçe burada açıklamalı içgörüler oluşacak.</p>}
              <p className="budget-note">Bu öneriler yalnızca uygulamaya kaydedilmiş verilere dayanır. Eksik işlem veya güncel olmayan bilgi varsa sonuçlar da eksik olabilir.</p>
            </section>
            {!Capacitor.isNativePlatform()&&inAppReminders.length>0&&<section className="in-app-reminder"><b>Yaklaşan hatırlatmalar</b>{inAppReminders.slice(0,3).map(item=><div key={item.id}><span>{item.date}</span><strong>{item.body}</strong></div>)}</section>}
            <div className="spendable-strip"><div><span>TOPLAM SERBEST BAKİYE · TRY</span><strong>{formatMoney(createMoney(tryPosition?.spendableMinorUnits ?? 0, 'TRY'))}</strong><small>{formatMoney(createMoney(tryPosition?.reservedMinorUnits ?? 0, 'TRY'))} bekleyen ödemeler için ayrıldı · Kart borcu {formatMoney(createMoney(totalCardDebt, 'TRY'))}</small></div><span className="spendable-icon"><CreditCard size={20} /></span></div>
            <section className="panel-card planning-card">
              <div className="panel-title"><div><h2>Bugün harcayabileceğin</h2><p>Bekleyen rezervler çıktıktan sonra, ay sonuna veya bilinen bir sonraki gelire kadar.</p></div><strong>{dailySpendable ? formatMoney(createMoney(dailySpendable.minorUnits,'TRY'))+'/gün' : '—'}</strong></div>
              {dailySpendable ? <p className="budget-note">{dailySpendable.daysRemaining} gün · dönem sonu {dailySpendable.periodEnd} · Bu tutar bir harcama hedefi değil, mevcut bakiyenin zamana bölünmüş üst sınır tahminidir.</p> : <p className="budget-note">TRY cinsinden aktif nakit/banka bakiyesi bulunamadı.</p>}
            </section>
            <section className="panel-card planning-card">
              <div className="panel-title"><div><h2>90 günlük nakit akışı</h2><p>Mevcut bakiyeler, tekrarlayanlar, bekleyen ödemeler ve kart ekstre vadeleri.</p></div><span className="tool-count">{cashflowForecast.reduce((sum,item)=>sum+item.events.length,0)} planlı hareket</span></div>
              {cashflowForecast.length ? cashflowForecast.map(forecast=><article className="forecast-currency" key={forecast.currency}>
                <div className="forecast-currency-head"><b>{forecast.currency}</b><span>Başlangıç {formatMoney(createMoney(forecast.startingBalanceMinorUnits,forecast.currency))}</span><strong className={forecast.lowestBalanceMinorUnits<0?'negative-text':'positive-text'}>En düşük {formatMoney(createMoney(forecast.lowestBalanceMinorUnits,forecast.currency))}</strong></div>
                <div className="forecast-low-date">En düşük bakiye günü: {forecast.lowestBalanceDate}</div>
                <div className="forecast-event-list">{forecast.events.slice(0,4).map((event,index)=><div key={event.date+event.title+event.source+index}><span>{event.date}</span><b>{event.title}</b><strong className={event.direction==='in'?'amount-positive':'amount-negative'}>{event.direction==='in'?'+':'−'}{formatMoney(createMoney(event.amountMinorUnits,event.currency))}</strong></div>)}</div>
                {forecast.events.length>4&&<small className="budget-note">+{forecast.events.length-4} planlı hareket daha</small>}
              </article>) : <p className="budget-note">Projeksiyon oluşturmak için aktif hesap ekle.</p>}
              <p className="budget-note">Bu bir senaryodur; plansız harcamaları, değişken gelirleri ve henüz girilmemiş ekstreleri öngöremez. Para birimleri birbirine çevrilmez.</p>
            </section>
            <div className="lower-grid">
              <section className="panel-card activity-card">
                <div className="panel-title"><div><h2>Son işlemler</h2><p>Kaydettiğin son finansal hareketler</p></div><button className="subtle-button" onClick={() => setTab('transactions')}>Tümünü gör <ChevronRight size={14} /></button></div>
                {recent.length ? <div className="mini-transactions">{recent.map(item => <TransactionRow key={item.id} item={item} accounts={accounts} categories={customCategories} onDelete={deleteTransaction} onEdit={editTransaction} />)}</div> : <EmptyState icon={<ArrowLeftRight size={21} />} title="Henüz bir hareket yok" detail="İlk gelir veya giderini ekleyerek başlayabilirsin." />}
              </section>
              <section className="panel-card goal-card"><div className="panel-title"><div><h2>Sermaye hedefleri</h2><p>Acil durum rezervin ve yatırım havuzun</p></div><button className="subtle-button" onClick={() => setTab('goals')}>Tümünü gör <ChevronRight size={14} /></button></div>{capitalGoals.length ? <div className="goal-overview-list">{capitalGoals.slice(0,2).map(goal => { const account = accounts.find(item => item.id === goal.accountId); const progress = account ? calculateCapitalGoalProgress(goal, account, calculateAccountBalance(account, transactions)) : {currentMinorUnits:0,remainingMinorUnits:goal.target.minorUnits,progressPercent:0}; return <div className="goal-overview-item" key={goal.id}><div><b>{goal.name}</b><span>{formatMoney(createMoney(progress.currentMinorUnits,goal.target.currency))} / {formatMoney(goal.target)}</span></div><div className="budget-track"><span style={{width:progress.progressPercent+'%'}} /></div></div>})}</div> : <div className="goal-empty"><Target size={23}/><span>Henüz sermaye hedefi yok.</span><button className="subtle-button" onClick={() => setTab('goals')}>Hedef oluştur <ChevronRight size={14}/></button></div>}</section>
            </div>
            <section className="panel-card net-worth-history">
              <div className="panel-title"><div><h2>Net varlık geçmişi</h2><p>Son 6 ay · TRY · Ay sonu / güncel bakiye</p></div><strong>{netWorthHistory[netWorthHistory.length - 1]?.complete ? formatMoney(createMoney(netWorthHistory[netWorthHistory.length - 1].netWorthMinorUnits, 'TRY')) : 'Eksik kur'}</strong></div>
              <div className="net-worth-chart">{netWorthHistory.map(point => {
                const maximum = Math.max(1, ...netWorthHistory.filter(item => item.complete).map(item => Math.abs(item.netWorthMinorUnits)))
                const height = Math.max(3, Math.abs(point.netWorthMinorUnits) / maximum * 100)
                return <div className="net-worth-column" key={point.month}>
                  <div className="net-worth-bar-wrap"><span className={point.netWorthMinorUnits < 0 ? 'net-worth-bar negative' : 'net-worth-bar'} style={{height: height + '%', opacity: point.complete ? 1 : 0.35}} /></div>
                  <b>{point.complete ? formatMoney(createMoney(point.netWorthMinorUnits, 'TRY')) : '—'}</b>
                  <small>{new Intl.DateTimeFormat('tr-TR', {month:'short'}).format(new Date(point.month + '-01T12:00:00'))}</small>
                  {!point.complete && <small>Kur eksik: {point.missingCurrencies.join(', ')}</small>}
                </div>
              })}</div>
              <div className="budget-note">Geçmiş aylar ay sonunda geçerli olan kurlarla çevrilir; içinde bulunduğumuz ay bugüne kadar kaydedilmiş hareketlerle hesaplanır. Eksik kur olan aylarda toplam gösterilmez.</div>
            </section>
          </>}
 
          {tab === 'exchange' && !loading && <>
            <div className="section-heading section-heading-top"><div><h2>Döviz kurları</h2><p>Kur değerlerini tarihleriyle kaydet; geçmiş hesaplamalarda doğru snapshot kullanılabilsin.</p></div></div>
            <form className="entry-form" onSubmit={saveExchangeRate}>
              <div className="form-heading"><div><h3>Manuel kur ekle</h3><p>1 birim temel para biriminin kaç birim karşılık para ettiğini gir.</p></div></div>
              <div className="form-row">
                <label>Temel para birimi<select value={rateBaseCurrency} onChange={event => setRateBaseCurrency(event.target.value)}>{['TRY','USD','EUR','GBP','JPY','CHF','CAD','AUD'].map(code => <option key={code} value={code}>{code}</option>)}</select></label>
                <label>Karşılık para birimi<select value={rateQuoteCurrency} onChange={event => setRateQuoteCurrency(event.target.value)}>{['TRY','USD','EUR','GBP','JPY','CHF','CAD','AUD'].map(code => <option key={code} value={code}>{code}</option>)}</select></label>
              </div>
              <div className="form-row">
                <label>Kur (1 {rateBaseCurrency} = ? {rateQuoteCurrency})<input inputMode="decimal" value={rateValue} onChange={event => setRateValue(event.target.value)} placeholder="Örn. 32,125" required /></label>
                <label>Geçerlilik tarihi<input type="datetime-local" value={rateEffectiveAt} onChange={event => setRateEffectiveAt(event.target.value)} required /></label>
              </div>
              <label>Kaynak / not<input value={rateSourceLabel} onChange={event => setRateSourceLabel(event.target.value)} placeholder="Örn. Banka alış kuru" maxLength={80} /></label>
              <div className="form-actions"><button className="primary-button" type="submit">Kuru kaydet</button></div>
            </form>
            <div className="section-heading"><div><h2>Kur geçmişi</h2><p>{exchangeRates.length} kayıt · En yeni geçerlilik tarihinden başlayarak</p></div><button className="secondary-button" type="button" onClick={() => void syncReferenceRates()} disabled={rateSyncing}>{rateSyncing ? 'Kurlar alınıyor…' : 'Güncel kurları al'}</button></div>
            {rateSyncMessage && <div className="budget-note" role="status">{rateSyncMessage}</div>}
            {exchangeRates.length ? <div className="account-list">{exchangeRates.map(rate => <article className="account-item" key={rate.id}><div className="account-symbol"><Coins size={19} /></div><div className="account-info"><b>1 {rate.baseCurrency} = {(rate.rateScaled / 100000000).toFixed(8).replace(/0+$/, '').replace(/\.$/, '')} {rate.quoteCurrency}</b><span>{new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(rate.effectiveAt))} · {rate.sourceLabel ?? 'Manuel giriş'}</span></div><button className="delete-button" onClick={() => deleteExchangeRate(rate.id)} aria-label="Kur kaydını sil"><Trash2 size={15} /></button></article>)}</div> : <EmptyState icon={<Coins size={21} />} title="Henüz kur kaydı yok" detail="İlk döviz kurunu ekleyerek tarihsel kur geçmişini oluşturmaya başla." />}
            <div className="budget-note">Otomatik kurlar Frankfurter üzerinden ECB günlük referans serisinden alınır; bunlar banka alış/satış fiyatı değildir. Her kayıt gözlem tarihini korur ve net varlık geçmişinde yalnızca ilgili tarihte geçerli kur kullanılır. Manuel kurlar da ayrıca saklanır. <a href="https://frankfurter.dev/" target="_blank" rel="noreferrer">Kaynak ve yöntem</a>.</div>
          </>}

          {tab === 'accounts' && !loading && <>
            <div className="section-heading section-heading-top"><div><h2>Hesapların</h2><p>Nakit, banka ve birikim hesaplarını tek yerde takip et.</p></div><button className="primary-button" onClick={() => { setShowAccountForm(value => !value); setShowTransactionForm(false) }}><Plus size={16} /> Hesap ekle</button></div>
            {showAccountForm && <form className="entry-form" onSubmit={saveAccount}>
              <div className="form-heading"><div><h3>Yeni hesap</h3><p>Hesabın başlangıç bakiyesini gir.</p></div><button type="button" className="icon-button" onClick={() => setShowAccountForm(false)}><X size={17} /></button></div>
              <label>Hesap adı<input value={accountName} onChange={event => setAccountName(event.target.value)} placeholder="Örn. Ana banka hesabım" required maxLength={50} /></label>
              <div className="form-row"><label>Hesap türü<select value={accountType} onChange={event => setAccountType(event.target.value as AccountType)}>{accountTypes.map(type => <option key={type.value} value={type.value}>{type.label}</option>)}</select></label><label>Para birimi<select value={accountCurrency} onChange={event => setAccountCurrency(event.target.value)}><option value="TRY">TRY · Türk lirası</option><option value="USD">USD · Amerikan doları</option><option value="EUR">EUR · Euro</option></select></label></div>
              <label>{accountType === 'credit' ? 'Mevcut kart borcu' : 'Açılış bakiyesi'}<input inputMode="decimal" value={accountOpening} onChange={event => setAccountOpening(event.target.value)} placeholder="0,00" required /></label>
              {accountType === 'credit' && <><div className="form-row"><label>Ekstre kesim günü (1–28)<input type="number" min="1" max="28" value={cardClosingDay} onChange={event => setCardClosingDay(event.target.value)} required /></label><label>Son ödeme günü (1–28)<input type="number" min="1" max="28" value={cardDueDay} onChange={event => setCardDueDay(event.target.value)} required /></label></div><label>Asgari ödeme oranı (%)<input type="number" min="0.01" max="100" step="0.01" value={cardMinimumPercent} onChange={event => setCardMinimumPercent(event.target.value)} required /></label><p className="field-hint">Bu oran tahmin içindir; bankanın ekstrede bildirdiği gerçek asgari tutar esas alınmalı.</p></>}
              <div className="form-actions"><button type="button" className="secondary-button" onClick={() => setShowAccountForm(false)}>Vazgeç</button><button className="primary-button" type="submit">Hesabı kaydet</button></div>
            </form>}
            {accounts.length ? <div className="account-list">{accounts.map(account => <article className="account-item" key={account.id}><div className="account-symbol"><Wallet size={19} /></div><div className="account-info"><b>{account.name}</b><span>{accountTypes.find(type => type.value === account.type)?.label}{account.archivedAt ? ' · ARŞİVLİ' : ''} · {account.type === 'credit' ? `Kesim ${account.statementClosingDay ?? '—'} · Son ödeme ${account.paymentDueDay ?? '—'} (${account.paymentDueDay ? getNextCardPaymentDate(account.paymentDueDay) : 'tarih yok'}) · Asgari %${account.minimumPaymentPercent ?? '—'} · Tahmini asgari ${formatMoney(createMoney(estimateMinimumCardPayment(Math.max(0, calculateAccountBalance(account, transactions)), account.minimumPaymentPercent) ?? 0, account.openingBalance.currency))}` : 'Açılış'} {formatMoney(account.openingBalance)}</span>{account.type === 'credit' && (() => { const statement = buildLatestCardStatement(account, transactions); return statement ? <small className="account-statement-summary">Son ekstre ({statement.closingDate}) · {formatMoney(createMoney(statement.statementBalanceMinorUnits, statement.currency))} · Son ödeme {statement.paymentDueDate}</small> : null })()}</div><strong>{formatMoney(createMoney(Math.abs(calculateAccountBalance(account, transactions)), account.openingBalance.currency))}{account.type === 'credit' ? <small className="account-debt-label">{calculateAccountBalance(account, transactions) < 0 ? 'Alacak' : 'Borç'}</small> : null}</strong>{account.archivedAt ? <button className="subtle-button" onClick={() => void restoreAccount(account.id)}>Geri yükle</button> : <button className="delete-button" onClick={() => void deleteAccount(account.id)} aria-label={account.name + ' hesabını arşivle'}><Trash2 size={16} /></button>}</article>)}</div> : <EmptyState icon={<Wallet size={21} />} title="Henüz hesabın yok" detail="İlk hesabını ekle; mevcut paranı COMPOUND içinde takip etmeye başlayalım." />}
            <AccountMaintenancePanel sections={['reconciliation','archive']} accounts={accounts} transactions={transactions} onDeletePermanently={permanentlyDeleteAccount} onSave={async item => { await transactionRepo.save(item); await reload() }} onArchive={async id => { await accountRepo.archive(id); await reload() }} onUnarchive={async id => { await accountRepo.unarchive(id); await reload() }} onCreateRecurring={async () => {}} />
          </>}

          {tab === 'transactions' && !loading && <>
            <div className="section-heading section-heading-top"><div><h2>İşlem geçmişi</h2><p>Gelir ve giderlerini kaydet, nakit akışını izle.</p></div><button className="primary-button" onClick={openNewTransaction}><Plus size={16} /> İşlem ekle</button></div>
            {showTransactionForm && <div className="transaction-entry-overlay" onClick={event => { if (event.target === event.currentTarget) setShowTransactionForm(false) }}><form className="entry-form transaction-entry-sheet" onSubmit={saveTransaction}>
              <div className="form-heading"><div><h3>{editingTransactionId ? 'İşlemi düzenle' : 'Yeni işlem'}</h3><p>Finansal hareketini yerel cihazına kaydet.</p></div><button type="button" className="icon-button" onClick={() => setShowTransactionForm(false)}><X size={17} /></button></div>
              {quickAddMode && !editingTransactionId ? <div className="quick-add-heading"><span>Hızlı ekle · son kullanılan hesap ve bugün seçili</span><button type="button" className="text-button" onClick={() => setQuickAddMode(false)}>Tam forma geç</button></div> : <div className="kind-switch"><button type="button" className={entryKind === 'expense' ? 'selected expense-choice' : ''} onClick={() => { setEntryKind('expense'); setEntryCategory('') }}><ArrowUpRight size={16} /> Gider</button><button type="button" className={entryKind === 'income' ? 'selected income-choice' : ''} onClick={() => { setEntryKind('income'); setEntryCategory('') }}><ArrowDownLeft size={16} /> Gelir</button><button type="button" className={entryKind === 'transfer' ? 'selected transfer-choice' : ''} onClick={() => { setEntryKind('transfer'); setEntryCategory('') }}><ArrowLeftRight size={16} /> Transfer</button></div>}
              <div className="form-row"><label className="money-entry-label">Tutar<div className="money-input-shell"><span>{accounts.find(account => account.id === entryAccount)?.openingBalance.currency ?? 'TRY'}</span><input className="money-entry-input" inputMode="decimal" value={entryAmount} onChange={event => setEntryAmount(event.target.value)} placeholder="0,00" required /></div></label>{!quickAddMode && <label>Hesap<select value={entryAccount} onChange={event => setEntryAccount(event.target.value)} required><option value="">Hesap seç</option>{accounts.map(account => <option key={account.id} value={account.id} disabled={account.archivedAt != null}>{account.name}{account.archivedAt ? ' · Arşivli' : ''} ({account.openingBalance.currency})</option>)}</select></label>}</div>
              <label>İşlem adı<input list="transaction-title-suggestions" value={entryTitle} onChange={event => setEntryTitle(event.target.value)} placeholder={entryKind === 'expense' ? 'Örn. Market alışverişi' : entryKind === 'income' ? 'Örn. Maaş' : 'Örn. Hesaplar arası aktarım'} required maxLength={70} /><datalist id="transaction-title-suggestions">{recentTitles.map(title => <option key={title} value={title}/>)}</datalist></label>
              {entryKind !== 'transfer' && <><label>Kategori<CategoryPicker categories={customCategories} kind={entryKind} value={entryCategory} onChange={setEntryCategory} allowNone /></label>{categorySuggestion && categorySuggestion.categoryId !== entryCategory && <button type="button" className="category-suggestion" onClick={() => setEntryCategory(categorySuggestion.categoryId)}>Öneriyi uygula: {customCategories.find(item => item.id === categorySuggestion.categoryId)?.name ?? 'Kategori'} · %{Math.round(categorySuggestion.confidence * 100)}<small>{categorySuggestion.reason}</small></button>}{entryCategory && entryTitle.trim() && !editingTransactionId && <button type="button" className="text-button" onClick={() => void saveCategoryAutomationRule()}>Bunu hep uygula</button>}</>}
              {quickAddMode && !editingTransactionId && <button type="button" className="text-button" onClick={() => { const last = transactions[0]; if (!last) return; setEntryTitle(last.title); setEntryAmount(String(last.amount.minorUnits / (10 ** getCurrencyFractionDigits(last.amount.currency))).replace('.', ',')); setEntryAccount(last.accountId); setEntryKind(last.kind); setQuickAddMode(last.kind !== 'transfer'); setEntryDestination(last.destinationAccountId ?? ''); setEntryCategory(last.splits?.[0]?.categoryId ?? last.categoryId ?? ''); setEntryTags((last.tags??[]).join(', ')); setEntrySplitEnabled(Boolean(last.splits?.length)); setEntrySplitCategory(last.splits?.[1]?.categoryId ?? ''); setEntrySplitAmount(last.splits?.[1] ? String(last.splits[1].amountMinorUnits/(10**getCurrencyFractionDigits(last.amount.currency))).replace('.',',') : '') }}>Son işlemi tekrar ekle</button>}
              {entryKind!=='transfer'&&<div className="transaction-extra-fields">
                <label className="check-label"><input type="checkbox" checked={entrySplitEnabled} onChange={event=>setEntrySplitEnabled(event.target.checked)}/> İşlemi iki kategoriye böl</label>
                {entrySplitEnabled&&<div className="form-row"><label>İkinci kategori<CategoryPicker categories={customCategories} kind={entryKind} value={entrySplitCategory} onChange={setEntrySplitCategory} required/></label><label>İkinci kategori tutarı<input inputMode="decimal" value={entrySplitAmount} onChange={event=>setEntrySplitAmount(event.target.value)} placeholder="0,00" required/></label></div>}
              </div>}
              <label>Etiketler (virgülle ayır)<input value={entryTags} onChange={event=>setEntryTags(event.target.value)} placeholder="market, aile, iş" maxLength={200}/></label>
              {entryKind === 'expense' && accounts.find(account => account.id === entryAccount)?.type === 'credit' && <div className="installment-entry"><label className="check-label"><input type="checkbox" checked={installmentEnabled || Boolean(editingTransactionId && transactions.find(item => item.id === editingTransactionId)?.installmentPlan)} disabled={Boolean(editingTransactionId && transactions.find(item => item.id === editingTransactionId)?.installmentPlan)} onChange={event => setInstallmentEnabled(event.target.checked)} /> Taksitli alışveriş</label>{installmentEnabled && !editingTransactionId && <div className="form-row"><label>Taksit sayısı<select value={installmentCount} onChange={event => setInstallmentCount(event.target.value)}>{Array.from({ length: 35 }, (_, index) => index + 2).map(count => <option key={count} value={count}>{count} taksit</option>)}</select></label><label>İlk taksit tarihi<input type="date" value={installmentFirstDueOn} onChange={event => setInstallmentFirstDueOn(event.target.value)} required /></label></div>}{editingTransactionId && transactions.find(item => item.id === editingTransactionId)?.installmentPlan && <p className="field-hint">Bu alışverişin taksit planı mevcut. Planı ödeme takviminden takip et.</p>}<p className="field-hint">Alışverişin tamamı kart borcuna bir kez eklenir. Kart ödemesini ayrıca banka → kart transferi olarak kaydet.</p></div>}
              {!quickAddMode && entryKind === 'transfer' && <label>Hedef hesap<select value={entryDestination} onChange={event => setEntryDestination(event.target.value)} required><option value="">Hedef hesap seç</option>{accounts.filter(account => account.archivedAt == null && account.id !== entryAccount && account.openingBalance.currency === accounts.find(item => item.id === entryAccount)?.openingBalance.currency).map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>}
              {!quickAddMode && <label>Tarih<input type="date" value={entryDate} onChange={event => setEntryDate(event.target.value)} required /></label>}
              {!accounts.length && <p className="form-hint">İşlem kaydetmek için önce Hesaplar bölümünden hesap oluştur.</p>}
              <div className="form-actions"><button type="button" className="secondary-button" onClick={() => setShowTransactionForm(false)}>Vazgeç</button><button className="primary-button" type="submit" disabled={!accounts.length}>{editingTransactionId ? 'Değişiklikleri kaydet' : 'İşlemi kaydet'}</button></div>
            </form></div>}

            {transactions.length ? <>
              <div className="transaction-filters transaction-filters-primary">
                <label className="search-field"><span>İşlem ara</span><input type="search" value={transactionSearch} onChange={event => {setTransactionSearch(event.target.value);setTransactionPage(1)}} placeholder="İsim, kategori veya hesap..." /></label>
                <label><span>Tür</span><select value={transactionKindFilter} onChange={event => {setTransactionKindFilter(event.target.value as 'all' | TransactionKind);setTransactionPage(1)}}><option value="all">Tüm işlemler</option><option value="income">Gelir</option><option value="expense">Gider</option><option value="transfer">Transfer</option></select></label>
                <label><span>Hesap</span><select value={transactionAccountFilter} onChange={event => {setTransactionAccountFilter(event.target.value);setTransactionPage(1)}}><option value="all">Tüm hesaplar</option>{accounts.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
              </div>
              <details className="transaction-advanced-filters">
                <summary>Gelişmiş filtreler <span>Tarih ve tutar aralığı</span></summary>
                <div className="transaction-filters transaction-filters-advanced">
                  <label><span>Başlangıç tarihi</span><input type="date" value={transactionFromDate} onChange={event=>{setTransactionFromDate(event.target.value);setTransactionPage(1)}} /></label>
                  <label><span>Bitiş tarihi</span><input type="date" value={transactionToDate} onChange={event=>{setTransactionToDate(event.target.value);setTransactionPage(1)}} /></label>
                  <label><span>Tutar para birimi</span><select value={transactionAmountCurrency} onChange={event=>{setTransactionAmountCurrency(event.target.value as CurrencyCode);setTransactionPage(1)}}><option value="TRY">TRY</option><option value="USD">USD</option><option value="EUR">EUR</option></select></label>
                  <label><span>En az tutar</span><input inputMode="decimal" value={transactionMinAmount} onChange={event=>{setTransactionMinAmount(event.target.value);setTransactionPage(1)}} placeholder="0,00" /></label>
                  <label><span>En fazla tutar</span><input inputMode="decimal" value={transactionMaxAmount} onChange={event=>{setTransactionMaxAmount(event.target.value);setTransactionPage(1)}} placeholder="0,00" /></label>
                </div>
              </details>
              <div className="panel-card transaction-list">{filteredTransactions.length ? transactionPageResult.items.map(item => <TransactionRow key={item.id} item={item} accounts={accounts} categories={customCategories} onDelete={deleteTransaction} onEdit={editTransaction} />) : <EmptyState icon={<ArrowLeftRight size={21} />} title="Eşleşen işlem bulunamadı" detail="Arama veya filtrelerini değiştirerek tekrar dene." />}</div>
              <div className="transaction-pagination"><span>{filteredTransactions.length} işlem · Sayfa {transactionPageResult.page}/{transactionPageResult.totalPages}</span><div><button type="button" className="secondary-button" disabled={transactionPageResult.page<=1} onClick={()=>setTransactionPage(value=>Math.max(1,value-1))}>Önceki</button><button type="button" className="secondary-button" disabled={transactionPageResult.page>=transactionPageResult.totalPages} onClick={()=>setTransactionPage(value=>Math.min(transactionPageResult.totalPages,value+1))}>Sonraki</button></div></div>
            </> : <EmptyState icon={<ArrowLeftRight size={21} />} title="İşlem geçmişin boş" detail="Bir hesap oluşturduktan sonra ilk gelir veya giderini ekleyebilirsin." />} 
            <details className="transaction-utilities">
              <summary>İçe aktarma, otomasyon ve kategori yönetimi <span>CSV · SMS · Abonelik · Kategoriler</span></summary>
              <div className="transaction-tools-grid">
              <StatementImportPanel accounts={accounts} transactions={transactions} categories={customCategories} rules={categoryRules} onImport={async items => { await transactionRepo.importBatch(items); await reload() }} onUndo={async batchId => { const count = await transactionRepo.undoImportBatch(batchId); await reload(); return count }} />
              <AccountMaintenancePanel sections={['sms','subscriptions']} accounts={accounts} transactions={transactions} onSave={async item => { await transactionRepo.save(item); await reload() }} onArchive={async id => { await accountRepo.archive(id); await reload() }} onUnarchive={async id => { await accountRepo.unarchive(id); await reload() }} onCreateRecurring={async suggestion => {
                const matchingTransactions = transactions.filter(item => suggestion.transactionIds.includes(item.id)).sort((a,b)=>a.occurredAt.localeCompare(b.occurredAt))
                const latest = matchingTransactions[matchingTransactions.length - 1]
                if (!latest) return
                const baseDate = new Date(latest.occurredAt)
                const anchorDay = baseDate.getDate()
                let monthOffset = 1
                let nextDate = new Date(baseDate)
                do {
                  const monthIndex = baseDate.getMonth() + monthOffset
                  const year = baseDate.getFullYear() + Math.floor(monthIndex / 12)
                  const month = monthIndex % 12
                  nextDate = new Date(year, month, Math.min(anchorDay, new Date(year, month + 1, 0).getDate()), 12)
                  monthOffset += 1
                } while (localDateString(nextDate) < localDateString())
                const template: RecurringTransaction = {
                  ...newRecordMetadata(), title: suggestion.title, kind: 'expense',
                  amount: createMoney(suggestion.typicalAmountMinorUnits, suggestion.currency),
                  accountId: suggestion.accountId, destinationAccountId: null, categoryId: null,
                  autoPost: false, frequency: 'monthly', interval: 1,
                  nextDueOn: localDateString(nextDate), anchorDay, anchorMonth: baseDate.getMonth() + 1,
                  endDate: null, status: 'active', note: 'İşlem geçmişinden tespit edilen abonelik önerisi.'
                }
                await recurringRepo.save(template)
                await reload()
              }} />
            </div>
              {(unassignedExpenses.length > 0 || unassignedIncomes.length > 0) && <section className="panel-card unassigned-panel">
              <div className="panel-title"><div><h3>Kategorisizler</h3><p>Kategori atanmamış işlemleri tek seferde düzenle.</p></div><span>{unassignedExpenses.length + unassignedIncomes.length}</span></div>
              {unassignedExpenses.length > 0 && <div className="unassigned-row"><span>Gider · {unassignedExpenses.length} işlem</span><select value={bulkExpenseCategory} onChange={event => setBulkExpenseCategory(event.target.value)}><option value="">Gider kategorisi seç</option>{customCategories.filter(item => item.kind === 'expense' && item.archivedAt === null).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select><button className="secondary-button" disabled={!bulkExpenseCategory} onClick={() => void applyBulkCategory(unassignedExpenses, bulkExpenseCategory)}>Uygula</button></div>}
              {unassignedIncomes.length > 0 && <div className="unassigned-row"><span>Gelir · {unassignedIncomes.length} işlem</span><select value={bulkIncomeCategory} onChange={event => setBulkIncomeCategory(event.target.value)}><option value="">Gelir kategorisi seç</option>{customCategories.filter(item => item.kind === 'income' && item.archivedAt === null).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select><button className="secondary-button" disabled={!bulkIncomeCategory} onClick={() => void applyBulkCategory(unassignedIncomes, bulkIncomeCategory)}>Uygula</button></div>}
            </section>}
              {retroactiveRule && <section className="retroactive-rule-panel"><div><b>Geçmişe dönük kural önizlemesi</b><span>“{retroactiveRule.pattern}” ifadesiyle eşleşen {retroactiveMatches.length} kategorisiz {retroactiveRule.kind === 'expense' ? 'gider' : 'gelir'} bulundu. Mevcut kategorili işlemler değiştirilmez.</span></div><div className="form-actions"><button className="secondary-button" onClick={() => setRetroactiveRule(null)}>Vazgeç</button><button className="primary-button" disabled={!retroactiveMatches.length} onClick={() => void applyRetroactiveRule()}>Eşleşenleri kategorilendir</button></div></section>}
              <CategoryManager
              categories={customCategories}
              showForm={showCategoryForm}
              editingCategoryId={editingCategoryId}
              onToggleForm={toggleCategoryForm}
              name={categoryName}
              onNameChange={setCategoryName}
              kind={categoryKind}
              onKindChange={value => { setCategoryKind(value); setCategoryParentId('') }}
              parentId={categoryParentId}
              onParentChange={setCategoryParentId}
              color={categoryColor}
              onColorChange={setCategoryColor}
              icon={categoryIcon}
              onIconChange={setCategoryIcon}
              onSubmit={saveCategory}
              onEdit={editCategory}
              onMerge={id => void mergeCategory(id)}
              onArchive={id => void deleteCategory(id)}
            />
            </details>
          </>}


          {tab === 'statistics' && !loading && <StatisticsPanel transactions={transactions} categories={customCategories} />}

          {tab === 'recurring' && !loading && <>
            <div className="section-heading section-heading-top">
              <div><h2>Tekrarlayan gelir ve giderler</h2><p>Maaş, kira, faturalar ve abonelikleri takvime bağla.</p></div>
              <button className="primary-button" onClick={() => { setEditingRecurringId(null); setRecurringTitle(''); setRecurringAmount(''); setRecurringAccount(accounts.find(item => item.type !== 'credit')?.id ?? ''); setRecurringDestination(''); setRecurringAutoPost(false); setRecurringKind('expense'); setRecurringCategory(''); setRecurringFrequency('monthly'); setRecurringInterval('1'); setRecurringStartDate(localDateString()); setRecurringEndDate(''); setShowRecurringForm(value => !value) }}><Plus size={16}/> Şablon ekle</button>
            </div>
            <div className="budget-note">Vadesi gelen kayıtları tek tek veya topluca onaylayabilirsin. İstersen seçtiğin şablonlar uygulama açıldığında en fazla 3 kaçırılmış dönem için otomatik işlenir.</div>
            {dueRecurringItems.length > 0 && <section className="due-recurring-banner">
              <div><b>Vadesi gelenler</b><span>{dueRecurringItems.length} tekrarlayan kayıt onay bekliyor.</span></div>
              <button className="primary-button" onClick={async () => { for (const item of dueRecurringItems) await recordRecurring(item) }}>Tümünü sırayla onayla</button>
            </section>}
            <section className="budget-summary recurring-forecast">
              <div><span>Önümüzdeki 90 gün</span><b>{forecastRows.length} planlı vade</b></div>
              {forecastTotals.map(total => <div key={total.currency}><span>{total.currency} · Beklenen gelir / gider</span><b className="amount-positive">{formatMoney(createMoney(total.income, total.currency as CurrencyCode))}</b><b className="amount-negative">{formatMoney(createMoney(total.expense, total.currency as CurrencyCode))}</b></div>)}
              {!forecastTotals.length && <div><span>Henüz tahmin oluşturacak aktif kayıt yok.</span></div>}
            </section>
            <div className="budget-note">90 günlük tahmin yalnızca planı gösterir. Önümüzdeki 30 gündeki banka/nakit hesabı giderleri, aynı ödeme zaten Ödemeler bölümündeyse çift sayılmadan serbest bakiyeden yumuşak rezerv edilir. Kredi kartı harcamaları rezervasyona eklenmez.</div>
            {showRecurringForm && <form className="entry-form" onSubmit={saveRecurring}>
              <div className="form-heading"><div><h3>{editingRecurringId ? 'Tekrarlayan kaydı düzenle' : 'Yeni tekrarlayan kayıt'}</h3><p>Gelir veya gider tekrarını tanımla.</p></div><button type="button" className="icon-button" onClick={() => {setShowRecurringForm(false);setEditingRecurringId(null)}}><X size={17}/></button></div>
              <div className="kind-switch">
                <button type="button" className={recurringKind === 'expense' ? 'selected expense-choice' : ''} onClick={() => {setRecurringKind('expense');setRecurringCategory('')}}><ArrowUpRight size={16}/> Gider</button>
                <button type="button" className={recurringKind === 'income' ? 'selected income-choice' : ''} onClick={() => {setRecurringKind('income');setRecurringCategory('')}}><ArrowDownLeft size={16}/> Gelir</button>
                <button type="button" className={recurringKind === 'transfer' ? 'selected transfer-choice' : ''} onClick={() => {setRecurringKind('transfer');setRecurringCategory('')}}><ArrowLeftRight size={16}/> Transfer</button>
              </div>
              <label>Kayıt adı<input value={recurringTitle} onChange={event => setRecurringTitle(event.target.value)} placeholder={recurringKind === 'income' ? 'Örn. Maaş' : 'Örn. Ev kirası'} maxLength={70} required/></label>
              <div className="form-row">
                <label>Tutar<input inputMode="decimal" value={recurringAmount} onChange={event => setRecurringAmount(event.target.value)} placeholder="0,00" required/></label>
                <label>{recurringKind === 'transfer' ? 'Kaynak hesap' : 'Hesap'}<select value={recurringAccount} onChange={event => setRecurringAccount(event.target.value)} required><option value="">Hesap seç</option>{accounts.filter(item => item.archivedAt == null && (item.type !== 'credit' || recurringKind === 'expense')).map(item => <option key={item.id} value={item.id}>{item.name} · {item.openingBalance.currency}</option>)}</select></label>
              </div>
              {recurringKind !== 'transfer' && <label>Kategori<CategoryPicker categories={customCategories} kind={recurringKind} value={recurringCategory} onChange={setRecurringCategory} allowNone /></label>}
              {recurringKind === 'transfer' && <label>Hedef hesap<select value={recurringDestination} onChange={event => setRecurringDestination(event.target.value)} required><option value="">Hedef hesap seç</option>{accounts.filter(item => item.archivedAt == null && item.id !== recurringAccount && item.type !== 'credit' && item.openingBalance.currency === accounts.find(account => account.id === recurringAccount)?.openingBalance.currency).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
              <div className="form-row">
                <label>Sıklık<select value={recurringFrequency} onChange={event => setRecurringFrequency(event.target.value as RecurringFrequency)}><option value="weekly">Haftalık</option><option value="monthly">Aylık</option><option value="yearly">Yıllık</option></select></label>
                <label>Her kaç {recurringFrequency === 'weekly' ? 'haftada' : recurringFrequency === 'monthly' ? 'ayda' : 'yılda'}?<input type="number" min="1" max="12" value={recurringInterval} onChange={event => setRecurringInterval(event.target.value)} required/></label>
              </div>
              <div className="form-row">
                <label>İlk vade<input type="date" value={recurringStartDate} onChange={event => setRecurringStartDate(event.target.value)} required/></label>
                <label>Bitiş tarihi (isteğe bağlı)<input type="date" value={recurringEndDate} onChange={event => setRecurringEndDate(event.target.value)}/></label>
              </div>
              <label className="check-label"><input type="checkbox" checked={recurringAutoPost} onChange={event => setRecurringAutoPost(event.target.checked)}/> Vade geldiğinde uygulama açılınca otomatik işle</label>
              <p className="field-hint">Kaçırılan dönemlerde en fazla 3 vade geriye dönük işlenir. Her vade yinelenmeye karşı korunur.</p>
              <div className="form-actions"><button type="button" className="secondary-button" onClick={() => {setShowRecurringForm(false);setEditingRecurringId(null)}}>Vazgeç</button><button className="primary-button" type="submit">Kaydet</button></div>
            </form>}
            {recurringItems.length ? <div className="recurring-list">{[...recurringItems].sort((a, b) => a.nextDueOn.localeCompare(b.nextDueOn)).map(item => {
              const account = accounts.find(candidate => candidate.id === item.accountId)
              const frequencyLabel = item.frequency === 'weekly' ? 'hafta' : item.frequency === 'monthly' ? 'ay' : 'yıl'
              const intervalLabel = item.interval === 1 ? 'Her' : 'Her ' + item.interval
              return <article className="recurring-item" key={item.id}>
                <div className={'recurring-mark ' + item.kind}>{item.kind === 'income' ? <ArrowDownLeft size={18}/> : <ArrowUpRight size={18}/>}</div>
                <div className="recurring-main">
                  <div className="recurring-title"><b>{item.title}</b><span className={'recurring-status ' + item.status}>{item.status === 'active' ? 'Aktif' : item.status === 'paused' ? 'Duraklatıldı' : 'Tamamlandı'}</span></div>
                  <span>{account?.name ?? 'Hesap bulunamadı'} · {intervalLabel} {frequencyLabel} · Sonraki vade {item.nextDueOn}</span>
                  <strong>{formatMoney(item.amount)}</strong>
                </div>
                <div className="recurring-actions">
                  <button className="delete-button" onClick={() => editRecurring(item)} aria-label="Düzenle"><Pencil size={14}/></button>
                  {item.status !== 'completed' && <button className="delete-button" onClick={() => void toggleRecurring(item)} title={item.status === 'active' ? 'Duraklat' : 'Devam ettir'}>{item.status === 'active' ? 'Ⅱ' : '▶'}</button>}
                  <button className="delete-button" onClick={() => void deleteRecurring(item.id)} aria-label="Sil"><Trash2 size={14}/></button>
                </div>
                {item.status === 'active' && <div className="recurring-due-actions"><button className="primary-button" onClick={() => void recordRecurring(item)}>İşleme dönüştür</button><button className="secondary-button" onClick={() => void skipRecurring(item)}>Bu dönemi atla</button></div>}
              </article>
            })}</div> : <EmptyState icon={<Repeat size={21}/>} title="Henüz tekrarlayan kayıt yok" detail="Maaşını, kirayı veya düzenli faturalarını bir kez tanımla; sonraki vadeleri burada yönet."/>}
          </>}

          {tab === 'obligations' && !loading && <>
            <div className="section-heading section-heading-top"><div><h2>Yaklaşan ödemeler</h2><p>Ödemelerini kaydet; bu tutarlar serbest bakiyenden ayrılsın.</p></div><button className="primary-button" onClick={() => setShowObligationForm(value => !value)}><Plus size={16} /> Ödeme ekle</button></div>

            <AccountMaintenancePanel sections={['card-payments']} accounts={accounts} transactions={transactions} onSave={async item => { await transactionRepo.save(item); await reload() }} onArchive={async id => { await accountRepo.archive(id); await reload() }} onUnarchive={async id => { await accountRepo.unarchive(id); await reload() }} onCreateRecurring={async () => {}} />
            <div className="budget-note">Bekleyen ödemeler para birimi bazında ayrılır. Ödeme yaptığında “Ödendi” olarak işaretle ve gerçek hesap hareketini ayrıca işlem olarak kaydet.</div>
            {showObligationForm && <form className="entry-form" onSubmit={saveObligation}>
              <div className="form-heading"><div><h3>Yeni ödeme</h3><p>Fatura, kira, taksit veya başka bir yükümlülük.</p></div><button type="button" className="icon-button" onClick={() => setShowObligationForm(false)}><X size={17} /></button></div>
              <label>Ödeme adı<input value={obligationTitle} onChange={event => setObligationTitle(event.target.value)} placeholder="Örn. Aralık kira" maxLength={80} required /></label>
              <div className="form-row"><label>Tutar<input inputMode="decimal" value={obligationAmount} onChange={event => setObligationAmount(event.target.value)} placeholder="Örn. 12.500,00" required /></label><label>Para birimi<select value={obligationCurrency} onChange={event => setObligationCurrency(event.target.value as CurrencyCode)}><option value="TRY">TRY</option><option value="USD">USD</option><option value="EUR">EUR</option></select></label></div>
              <div className="form-row"><label>Son ödeme tarihi<input type="date" value={obligationDueOn} onChange={event => setObligationDueOn(event.target.value)} required /></label><label>İlgili hesap<select value={obligationAccount} onChange={event => setObligationAccount(event.target.value)}><option value="">Belirtilmedi</option>{accounts.filter(account => account.archivedAt == null && account.openingBalance.currency === obligationCurrency).map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label></div>
              <div className="form-actions"><button type="button" className="secondary-button" onClick={() => setShowObligationForm(false)}>Vazgeç</button><button className="primary-button" type="submit">Ödemeyi kaydet</button></div>
            </form>}
            {forecastRows.some(row => row.kind === 'expense') && <>
              <div className="section-heading"><div><h2>Tekrarlayan ödeme tahminleri</h2><p>Önümüzdeki 90 günde beklenen düzenli giderler.</p></div></div>
              <div className="budget-note">Bunlar tekrarlayan şablonlardan üretilen tahminlerdir; henüz gerçek ödeme veya rezerv değildir. Vadesi geldiğinde Tekrarlayanlar ekranından onaylayarak işleme dönüştürebilirsin.</div>
              <div className="panel-card obligation-list">{forecastRows.filter(row => row.kind === 'expense').map((row, index) => <article className="obligation-row" key={row.templateId + '-' + row.dueOn + '-' + index}>
                <div className="obligation-date"><b>{new Intl.DateTimeFormat('tr-TR', { day: '2-digit' }).format(new Date(row.dueOn + 'T12:00:00'))}</b><small>{new Intl.DateTimeFormat('tr-TR', { month: 'short' }).format(new Date(row.dueOn + 'T12:00:00'))}</small></div>
                <div className="obligation-info"><b>{row.title}</b><span>Tekrarlayan tahmin · {accounts.find(account => account.id === row.accountId)?.name ?? 'Hesap belirtilmedi'} · {row.dueOn}</span></div>
                <strong>{formatMoney(row.amount)}</strong>
                <span className="recurring-status">Tahmin</span>
              </article>)}</div>
            </>}
            {transactions.some(item => item.installmentPlan) && <><div className="section-heading"><div><h2>Taksit takvimi</h2><p>Kart alışverişlerinin gelecek ödeme parçaları.</p></div></div><div className="budget-note">Satın alma tutarı kart borcuna zaten tam olarak yansıtılmıştır. Ödemeyi yaptığında banka hesabından karta transfer kaydet.</div><div className="panel-card obligation-list">{transactions.filter(item => item.installmentPlan).flatMap(transaction => transaction.installmentPlan!.installments.map((part, index) => ({ transaction, part, index }))).sort((a, b) => a.part.dueOn.localeCompare(b.part.dueOn)).map(({ transaction, part, index }) => <article className="obligation-row" key={transaction.id + '-' + index}><div className="obligation-date"><b>{index + 1}</b><small>/{transaction.installmentPlan!.count}</small></div><div className="obligation-info"><b>{transaction.title}</b><span>{part.dueOn} · {part.status === 'paid' ? 'Ödendi' : 'Bekliyor'}</span></div><strong>{formatMoney(createMoney(part.amountMinorUnits, transaction.amount.currency))}</strong><button className="delete-button" onClick={() => void updateInstallmentStatus(transaction, index, part.status === 'paid' ? 'pending' : 'paid')} aria-label={part.status === 'paid' ? 'Bekliyor işaretle' : 'Ödendi işaretle'} title={part.status === 'paid' ? 'Bekliyor' : 'Ödendi'}>{part.status === 'paid' ? '↶' : '✓'}</button></article>)}</div></>}
            {obligations.length ? <div className="panel-card obligation-list">{obligations.map(item => <article className="obligation-row" key={item.id}><div className="obligation-date"><b>{new Intl.DateTimeFormat('tr-TR', { day: '2-digit' }).format(new Date(item.dueOn + 'T12:00:00'))}</b><small>{new Intl.DateTimeFormat('tr-TR', { month: 'short' }).format(new Date(item.dueOn + 'T12:00:00'))}</small></div><div className="obligation-info"><b>{item.title}</b><span>{item.status === 'pending' ? 'Bekliyor' : item.status === 'paid' ? 'Ödendi' : 'İptal edildi'} · {item.dueOn}</span></div><strong>{formatMoney(item.amount)}</strong>{item.status === 'pending' && <button className="delete-button" onClick={() => void updateObligationStatus(item, 'paid')} aria-label={item.title + ' ödendi işaretle'} title="Ödendi">✓</button>}{item.status === 'paid' && <button className="delete-button" onClick={() => void updateObligationStatus(item, 'pending')} aria-label={item.title + ' bekliyor işaretle'} title="Bekliyor">↶</button>}<button className="delete-button" onClick={() => void deleteObligation(item.id)} aria-label={item.title + ' kaydını sil'}><Trash2 size={15} /></button></article>)}</div> : <EmptyState icon={<CreditCard size={21} />} title="Yaklaşan ödeme yok" detail="Kira, fatura veya taksitlerini ekleyerek ne kadar paranı ayırman gerektiğini gör." />}
          </>}

          {tab === 'budgets' && !loading && <>
            <div className="section-heading section-heading-top"><div><h2>Aylık bütçelerin</h2><p>Kategorilere limit koy; harcadığın ve kalan tutarı takip et.</p></div><button className="primary-button" onClick={() => { setEditingBudgetId(null); setBudgetAmount(''); setBudgetIncludeDescendants(false); setShowBudgetForm(value => !value) }}><Plus size={16} /> Bütçe ekle</button></div>
            <div className="budget-note">Bütçeler şu an TRY ve takvim ayı bazında çalışır. Harcamalar, işlemlerde seçtiğin kategoriye göre hesaplanır.</div>
            {(() => {
              const suggestions = recommendBudgetsFromHistory(transactions).filter(item=>item.currency==='TRY'&&customCategories.some(category=>category.id===item.categoryId&&category.archivedAt===null)&&!budgets.some(budget=>budget.categoryId===item.categoryId&&budget.startsOn.slice(0,7)===monthPrefix))
              return suggestions.length ? <section className="panel-card budget-suggestions"><div className="panel-title"><div><h2>Geçmiş harcamalardan bütçe önerileri</h2><p>Son üç tamamlanmış ayın ortalaması + %10 tampon. Mevcut ay dahil değil.</p></div></div>
                {suggestions.slice(0,6).map(item=>{const category=customCategories.find(value=>value.id===item.categoryId);return <article className="budget-suggestion-row" key={item.categoryId}><div><b>{category?.name??'Arşivli kategori'}</b><small>Ortalama {formatMoney(createMoney(item.averageMonthlyMinorUnits,item.currency))} · {item.monthsObserved}/3 ay</small></div><strong>{formatMoney(createMoney(item.recommendedMinorUnits,item.currency))}</strong><button className="subtle-button" type="button" onClick={async()=>{try{const now=new Date();await budgetRepo.save({...newRecordMetadata(now),categoryId:item.categoryId,amount:createMoney(item.recommendedMinorUnits,item.currency),period:'monthly',startsOn:localMonthKey(now)+'-01',includeDescendants:false});await reload()}catch(cause){setError(cause instanceof Error?cause.message:'Bütçe önerisi uygulanamadı.')}}}>Tek dokunuşla uygula</button></article>})}
              </section> : null
            })()}
            {showBudgetForm && <form className="entry-form" onSubmit={saveBudget}>
              <div className="form-heading"><div><h3>{editingBudgetId ? 'Bütçeyi düzenle' : 'Yeni aylık bütçe'}</h3><p>Bu ay için kategori harcama limiti belirle.</p></div><button type="button" className="icon-button" onClick={() => { setShowBudgetForm(false); setEditingBudgetId(null); setBudgetIncludeDescendants(false) }}><X size={17} /></button></div>
              <label>Kategori<CategoryPicker categories={customCategories} kind="expense" value={budgetCategory} onChange={setBudgetCategory} required /></label>
              <label>Aylık limit (TRY)<input inputMode="decimal" value={budgetAmount} onChange={event => setBudgetAmount(event.target.value)} placeholder="Örn. 5.000,00" required /></label><label className="check-label"><input type="checkbox" checked={budgetIncludeDescendants} onChange={event => setBudgetIncludeDescendants(event.target.checked)} /> Alt kategorilerin harcamalarını da dahil et</label>
              <div className="form-actions"><button type="button" className="secondary-button" onClick={() => { setShowBudgetForm(false); setEditingBudgetId(null) }}>Vazgeç</button><button className="primary-button" type="submit">{editingBudgetId ? 'Değişiklikleri kaydet' : 'Bütçeyi kaydet'}</button></div>
            </form>}
            {(() => {
              const monthBudgets = budgets.filter(item => item.startsOn.slice(0, 7) === monthPrefix && item.amount.currency === 'TRY')
              const monthExpenses = transactions.filter(item => item.kind === 'expense' && localMonthKey(new Date(item.occurredAt)) === monthPrefix && item.amount.currency === 'TRY')
              const totalLimit = monthBudgets.reduce((sum, item) => sum + item.amount.minorUnits, 0)
              const totalSpent = monthBudgets.reduce((sum, item) => sum + calculateBudgetSpent(item, customCategories, monthExpenses), 0)
              return <>
                {monthBudgets.length > 0 && <div className="budget-summary"><div><span>Toplam limit</span><b>{formatMoney(createMoney(totalLimit, 'TRY'))}</b></div><div><span>Bu kategorilerde harcanan</span><b>{formatMoney(createMoney(totalSpent, 'TRY'))}</b></div><div><span>Kalan</span><b className={totalLimit - totalSpent < 0 ? 'amount-negative' : 'amount-positive'}>{formatMoney(createMoney(totalLimit - totalSpent, 'TRY'))}</b></div></div>}
                {monthBudgets.length ? <div className="budget-list">{monthBudgets.map(budget => {
                  const spent = calculateBudgetSpent(budget, customCategories, monthExpenses)
                  const remaining = budget.amount.minorUnits - spent
                  const percent = Math.round(spent / budget.amount.minorUnits * 100)
                  const history = recommendBudgetsFromHistory(transactions).find(item=>item.categoryId===budget.categoryId&&item.currency===budget.amount.currency)
                  const trend = history ? calculateBudgetTrend(history.monthlyTotals,budget.amount.minorUnits) : null
                  return <article className="budget-item" key={budget.id}><div className="budget-item-top"><div><b>{customCategories.find(category => category.id === budget.categoryId)?.name ?? budget.categoryId}</b><span>{formatMoney(createMoney(spent, 'TRY'))} / {formatMoney(budget.amount)}</span></div><strong className={remaining < 0 ? 'amount-negative' : 'amount-positive'}>{remaining < 0 ? 'Limit aşıldı' : formatMoney(createMoney(remaining, 'TRY')) + ' kaldı'}</strong></div><div className="budget-track"><span className={percent > 100 ? 'over' : ''} style={{ width: Math.min(percent, 100) + '%' }} /></div>{trend&&(trend.trend==='rising'||trend.overLimitMonths>0)&&<p className="budget-trend-warning">{trend.trend==='rising'?'Son aylarda harcama yükseliyor. ':''}{trend.overLimitMonths>0?'Son 3 ayın '+trend.overLimitMonths+' ayında limit aşıldı.':''}</p>}<div className="budget-item-bottom"><span>{percent}% kullanıldı</span><div><button className="delete-button" onClick={() => editBudget(budget)} aria-label={budget.categoryId + ' bütçesini düzenle'}><Pencil size={14} /></button><button className="delete-button" onClick={() => void deleteBudget(budget.id)} aria-label={budget.categoryId + ' bütçesini sil'}><Trash2 size={14} /></button></div></div></article>
                })}</div> : <EmptyState icon={<CreditCard size={21} />} title="Bu ay için bütçe yok" detail="İlk kategori limitini belirle; harcamaların otomatik takip edilsin." />}
              </>
            })()}
          </>}

          {tab === 'allocation' && !loading && (() => {
            const dueThisMonth = obligations.filter(item => item.status === 'pending' && item.amount.currency === 'TRY' && item.dueOn.slice(0, 7) === monthPrefix)
            const preview = calculateIncomeAllocation({ minorUnits: monthIncome, currency: 'TRY' }, dueThisMonth.map(item => item.amount), allocationRule ?? { spendingBasisPoints: 5000, emergencyBasisPoints: 2000, investmentBasisPoints: 3000 })
            const totalPercent = Number(spendingPercent) + Number(emergencyPercent) + Number(investmentPercent)
            return <>
              <div className="section-heading section-heading-top"><div><h2>Geliri bilinçli dağıt</h2><p>Önce yaklaşan zorunlu ödemeleri ayır, kalan geliri hedeflerine böl.</p></div></div>
              <div className="budget-note">Bu ekran bir planlama hesabıdır; bankalar arasında otomatik para transferi yapmaz. Şimdilik TRY ve bu ay kaydedilmiş gelirler üzerinden çalışır.</div>
              <form className="entry-form allocation-form" onSubmit={saveAllocationRule}>
                <div className="form-heading"><div><h3>Dağılım kuralları</h3><p>Yüzdeler, zorunlu ödemeler ayrıldıktan sonra kalan tutara uygulanır.</p></div></div>
                <div className="allocation-fields">
                  <label>Günlük harcama (%)<input type="number" min="0" max="100" step="0.01" value={spendingPercent} onChange={event => setSpendingPercent(event.target.value)} required /></label>
                  <label>Acil durum rezervi (%)<input type="number" min="0" max="100" step="0.01" value={emergencyPercent} onChange={event => setEmergencyPercent(event.target.value)} required /></label>
                  <label>Yatırım sermayesi (%)<input type="number" min="0" max="100" step="0.01" value={investmentPercent} onChange={event => setInvestmentPercent(event.target.value)} required /></label>
                </div>
                <div className={Math.abs(totalPercent - 100) < 0.000001 ? 'allocation-total valid' : 'allocation-total'}>Toplam: %{Number.isFinite(totalPercent) ? totalPercent.toFixed(2).replace('.', ',') : '—'} · Tam %100 olmalı</div>
                <button className="primary-button" type="submit">Dağılımı kaydet</button>
              </form>
              <div className="section-heading"><div><h2>Bu ayın dağılım simülasyonu</h2><p>{formatMoney(createMoney(monthIncome, 'TRY'))} kaydedilmiş gelir · {dueThisMonth.length} bekleyen zorunlu ödeme</p></div></div>
              <div className="allocation-results">
                <article className="allocation-result"><span>Önce ayrılan ödemeler</span><b>{formatMoney(preview.obligationsReserved)}</b><small>Bu ay vadesi gelen TRY yükümlülükleri</small></article>
                <article className="allocation-result"><span>Günlük harcama</span><b>{formatMoney(preview.spending)}</b><small>Kalan tutarın %{(allocationRule?.spendingBasisPoints ?? 5000) / 100}</small></article>
                <article className="allocation-result"><span>Acil durum rezervi</span><b>{formatMoney(preview.emergency)}</b><small>Beklenmedik giderler için ayrı havuz</small></article>
                <article className="allocation-result"><span>Yatırım sermayesi</span><b>{formatMoney(preview.investment)}</b><small>Uzun vadeli büyüme için</small></article>
              </div>
              {preview.obligationShortfall.minorUnits > 0 && <div className="error-banner">Zorunlu ödemeler gelirini {formatMoney(preview.obligationShortfall)} aşıyor. Bu ay dağıtılabilir tutar kalmadı.</div>}
              {(() => {
                let executionPreview = null
                try {
                  const parsed = parseMoneyInput(allocationAmount, 'TRY')
                  if (parsed.minorUnits > 0) executionPreview = calculateIncomeAllocation(parsed, [], allocationRule ?? { spendingBasisPoints: 5000, emergencyBasisPoints: 2000, investmentBasisPoints: 3000 })
                } catch { /* Keep the preview empty while the amount is incomplete. */ }
                const emergencyTargets = capitalGoals.filter(goal => goal.kind === 'emergency' && accounts.some(account => account.id === goal.accountId && account.type !== 'credit' && account.openingBalance.currency === 'TRY'))
                const investmentTargets = capitalGoals.filter(goal => goal.kind === 'investment' && accounts.some(account => account.id === goal.accountId && account.type !== 'credit' && account.openingBalance.currency === 'TRY'))
                return <form className="entry-form allocation-form" onSubmit={executeAllocation}>
                  <div className="form-heading"><div><h3>Gerçek para aktarımı</h3><p>Aktarılacak tutarı sen belirlersin; COMPOUND yalnızca onayladığında hesaplar arasında transfer kaydı oluşturur.</p></div></div>
                  <label>Kaynak hesap<select value={allocationSourceAccount} onChange={event => setAllocationSourceAccount(event.target.value)} required><option value="">Kaynak hesabı seç</option>{accounts.filter(account => account.archivedAt == null && account.type !== 'credit' && account.openingBalance.currency === 'TRY').map(account => <option key={account.id} value={account.id}>{account.name} · {formatMoney(createMoney(calculateAccountBalance(account, transactions), 'TRY'))}</option>)}</select></label>
                  <label>Dağıtılacak tutar (TRY)<input value={allocationAmount} onChange={event => setAllocationAmount(event.target.value)} inputMode="decimal" placeholder="Örn. 10.000" required /></label>
                  <div className="allocation-fields">
                    <label>Acil durum hedefi<select value={allocationEmergencyGoal} onChange={event => setAllocationEmergencyGoal(event.target.value)}><option value="">Hedef seç</option>{emergencyTargets.map(goal => <option key={goal.id} value={goal.id}>{goal.name}</option>)}</select></label>
                    <label>Yatırım hedefi<select value={allocationInvestmentGoal} onChange={event => setAllocationInvestmentGoal(event.target.value)}><option value="">Hedef seç</option>{investmentTargets.map(goal => <option key={goal.id} value={goal.id}>{goal.name}</option>)}</select></label>
                  </div>
                  {executionPreview && <div className="allocation-results">
                    <article className="allocation-result"><span>Günlük harcama · kaynakta kalır</span><b>{formatMoney(executionPreview.spending)}</b></article>
                    <article className="allocation-result"><span>Acil durum aktarımı</span><b>{formatMoney(executionPreview.emergency)}</b></article>
                    <article className="allocation-result"><span>Yatırım aktarımı</span><b>{formatMoney(executionPreview.investment)}</b></article>
                  </div>}
                  <div className="budget-note">Bu tutar, zorunlu ödemeler ve diğer ihtiyaçlar ayrıldıktan sonra gerçekten aktarabileceğin para olmalı. Günlük harcama payı kaynak hesapta kalır. İşlem geçmişine iki ayrı transfer olarak kaydedilir; iki transfer birlikte veya hiç kaydedilir.</div>
                  <button className="primary-button" type="submit" disabled={!allocationSourceAccount || !allocationAmount}>Dağılımı hesaplara aktar</button>
                </form>
              })()}
              {transactions.some(item => item.kind === 'transfer' && item.note?.includes('Para dağılımı ekranından kullanıcı onayıyla oluşturuldu.')) && <>
                <div className="section-heading"><div><h2>Gerçekleşen sermaye aktarımları</h2><p>Bu ekrandan onayladığın ve hesap hareketlerine kaydedilen transferler.</p></div></div>
                <div className="panel-card obligation-list">{transactions.filter(item => item.kind === 'transfer' && item.note?.includes('Para dağılımı ekranından kullanıcı onayıyla oluşturuldu.')).slice(0, 8).map(item => {
                  const source = accounts.find(account => account.id === item.accountId)
                  const destination = accounts.find(account => account.id === item.destinationAccountId)
                  return <article className="obligation-row" key={item.id}>
                    <div className="obligation-date"><b>{new Intl.DateTimeFormat('tr-TR', {day:'2-digit'}).format(new Date(item.occurredAt))}</b><small>{new Intl.DateTimeFormat('tr-TR', {month:'short'}).format(new Date(item.occurredAt))}</small></div>
                    <div className="obligation-info"><b>{item.title}</b><span>{source?.name ?? 'Kaynak hesap'} → {destination?.name ?? 'Hedef hesap'}</span></div>
                    <strong>{formatMoney(item.amount)}</strong>
                  </article>
                })}</div>
              </>}
              <div className="budget-note">Aylık simülasyon geçmiş gelirleri gösterir; gerçek aktarım formu ise senin girdiğin tutar üzerinden çalışır. Aynı aylık geliri otomatik olarak yeniden dağıtmaz.</div>
            </>
          })()}

          {tab === 'goals' && !loading && <>
            <div className="section-heading section-heading-top"><div><h2>Sermaye havuzların</h2><p>Acil durum güvenliği ve uzun vadeli yatırım sermayesini ayrı takip et.</p></div><button className="primary-button" onClick={() => { setEditingGoalId(null); setGoalName(''); setGoalKind('emergency'); setGoalTarget(''); setGoalAccountId(''); setGoalTargetDate(''); setShowGoalForm(value => !value) }}><Plus size={16}/> Hedef oluştur</button></div>
            <div className="budget-note">Bir hedefe bağladığın hesabı o havuz için ayrı tut. Hedefin mevcut tutarı, o hesabın gerçek bakiyesinden hesaplanır; aynı hesap iki hedefte sayılmaz.</div>
            {showGoalForm && <form className="entry-form goal-form" onSubmit={saveCapitalGoal}>
              <div className="form-heading"><div><h3>{editingGoalId ? 'Hedefi düzenle' : 'Yeni sermaye hedefi'}</h3><p>Hedefi özel bir hesaba bağla; bakiye işlemlerden otomatik güncellensin.</p></div><button type="button" className="icon-button" onClick={() => {setShowGoalForm(false);setEditingGoalId(null)}} aria-label="Formu kapat"><X size={16}/></button></div>
              <label>Hedef adı<input value={goalName} onChange={event=>setGoalName(event.target.value)} placeholder="Örn. 6 aylık acil durum fonu" required maxLength={60}/></label>
              <div className="form-grid">
                <label>Hedef türü<select value={goalKind} onChange={event=>setGoalKind(event.target.value as CapitalGoalKind)}><option value="emergency">Acil durum rezervi</option><option value="investment">Yatırım sermayesi</option></select></label>
                <label>Bağlı hesap<select value={goalAccountId} onChange={event=>setGoalAccountId(event.target.value)} required><option value="">Hesap seç</option>{accounts.filter(item=>item.archivedAt==null && item.type!=='credit' && !capitalGoals.some(goal=>goal.accountId===item.id && goal.id!==editingGoalId)).map(item=><option key={item.id} value={item.id}>{item.name} · {item.openingBalance.currency}</option>)}</select></label>
              </div>
              <div className="form-grid">
                <label>Hedef tutar<input value={goalTarget} onChange={event=>setGoalTarget(event.target.value)} placeholder="Örn. 100000" inputMode="decimal" required/></label>
                <label>Hedef tarihi (isteğe bağlı)<input type="date" value={goalTargetDate} onChange={event=>setGoalTargetDate(event.target.value)}/></label>
              </div>
              <button className="primary-button" type="submit">Hedefi kaydet</button>
            </form>}
            {capitalGoals.length ? <div className="capital-goal-list">{capitalGoals.map(goal=>{const account=accounts.find(item=>item.id===goal.accountId);const progress=account?calculateCapitalGoalProgress(goal,account,calculateAccountBalance(account,transactions)):{currentMinorUnits:0,remainingMinorUnits:goal.target.minorUnits,progressPercent:0};const pace=calculateRequiredMonthlyContribution(goal,progress.currentMinorUnits);const history=account?calculateCapitalGoalHistory(goal,account,transactions).slice(-6):[];const historyMax=Math.max(1,...history.map(point=>point.balanceMinorUnits));const contributed=history.reduce((sum,point)=>sum+point.contributionsMinorUnits,0);const withdrawn=history.reduce((sum,point)=>sum+point.withdrawalsMinorUnits,0);const lastPoint=history[history.length-1];return <article className="capital-goal-card" key={goal.id}>
              <div className="capital-goal-top"><div><span className="goal-kind-label">{goal.kind==='emergency'?'ACİL DURUM REZERVİ':'YATIRIM SERMAYESİ'}</span><h3>{goal.name}</h3><small>{account?.name??'Bağlı hesap bulunamadı'} · {goal.targetDate?new Intl.DateTimeFormat('tr-TR',{dateStyle:'medium'}).format(new Date(goal.targetDate+'T12:00:00')):'Hedef tarihi yok'}</small></div><div className="goal-actions"><button className="delete-button" onClick={()=>editCapitalGoal(goal)} aria-label="Hedefi düzenle"><Pencil size={14}/></button><button className="delete-button" onClick={()=>void deleteCapitalGoal(goal.id)} aria-label="Hedefi sil"><Trash2 size={14}/></button></div></div>
              <div className="capital-goal-values"><strong>{formatMoney(createMoney(progress.currentMinorUnits,goal.target.currency))}</strong><span> / {formatMoney(goal.target)}</span></div>
              <div className="budget-track"><span style={{width:progress.progressPercent+'%'}}/></div>
              <div className="capital-goal-bottom"><span>%{progress.progressPercent.toFixed(1).replace('.',',')} tamamlandı</span><b>{progress.remainingMinorUnits===0?'Hedef tamamlandı':formatMoney(createMoney(progress.remainingMinorUnits,goal.target.currency))+' kaldı'}</b></div><div className="goal-history-block"><div className="goal-history-heading"><b>Son 6 ay</b><span>Hesap hareketlerinden</span></div><div className="goal-history-chart">{history.map(point=><div className="goal-history-column" key={point.month}><div className="goal-history-bar-wrap"><span className="goal-history-bar" style={{height:Math.max(5,point.balanceMinorUnits/historyMax*100)+'%'}} /></div><small>{new Intl.DateTimeFormat('tr-TR',{month:'short'}).format(new Date(point.month+'-01T12:00:00')).replace('.','')}</small></div>)}</div><div className="goal-history-totals"><span><i className="history-in-dot"/> Eklenen <b>{formatMoney(createMoney(contributed,goal.target.currency))}</b></span><span><i className="history-out-dot"/> Çekilen <b>{formatMoney(createMoney(withdrawn,goal.target.currency))}</b></span></div>{lastPoint&&<div className="goal-history-last">Son ay net değişim: <b className={lastPoint.netChangeMinorUnits>=0?'positive-text':'negative-text'}>{lastPoint.netChangeMinorUnits>0?'+':''}{formatMoney(createMoney(lastPoint.netChangeMinorUnits,goal.target.currency))}</b></div>}</div><div className="goal-monthly-pace">{progress.remainingMinorUnits===0?'Hedefe ulaşıldı':pace?`Hedef tarihine yetişmek için ayda ${formatMoney(createMoney(pace.minorUnits,goal.target.currency))} ayır.`:goal.targetDate?'Hedef tarihi geçmiş. Yeni tarih belirle.':'Hedef tarihi eklersen gerekli aylık katkıyı hesaplarım.'}</div>{pace&&pace.minorUnits>0&&account&&<button type="button" className="subtle-button goal-recurring-action" onClick={async()=>{const source=accounts.find(item=>item.id!==account.id&&item.type!=='credit'&&item.archivedAt==null&&item.openingBalance.currency===goal.target.currency);if(!source){setError('Bu hedef için aynı para biriminde ayrı bir kaynak hesap gerekli.');return}const todayKey=localDateString();const [,month,day]=todayKey.split('-').map(Number);const template:RecurringTransaction={...newRecordMetadata(),title:goal.name+' · aylık hedef katkısı',kind:'transfer',amount:createMoney(pace.minorUnits,goal.target.currency),accountId:source.id,destinationAccountId:account.id,categoryId:null,autoPost:false,frequency:'monthly',interval:1,nextDueOn:todayKey,anchorDay:day,anchorMonth:month,endDate:goal.targetDate,status:'active',note:'Sermaye hedefinin kalan tutarına göre önerilen aylık transfer. Otomatik kayıt kapalı.'};try{await recurringRepo.save(template);await reload();setError('Aylık hedef katkısı için tekrarlayan transfer şablonu oluşturuldu. Otomatik kayıt kapalı.')}catch(cause){setError(cause instanceof Error?cause.message:'Şablon oluşturulamadı.')}}}>Aylık katkı transfer şablonu oluştur</button>}
            </article>})}</div> : <EmptyState icon={<Target size={21}/>} title="Henüz sermaye hedefin yok" detail="Acil durum fonu veya yatırım sermayesi için ilk hedefini oluştur."/>}
          </>}


          {tab === 'settings' && !loading && <>
            <div className="section-heading section-heading-top"><div><h2>Veri ve güvenlik</h2><p>Finansal kayıtların bu cihazda saklanır. Yedeklerini düzenli olarak dışarı aktar.</p></div></div>
            <section className="panel-card notification-settings">
              <div className="panel-title"><div><h2>Hatırlatmalar</h2><p>Vade, bütçe ve aylık yedek hatırlatmaları. Banka bağlantısı veya sunucu gerekmez.</p></div></div>
              <p className="budget-note">{localReminderStatus}. Android'de bildirim izni yalnızca sen etkinleştirdiğinde istenir. PWA'da bildirim yerine uygulama içi hatırlatma bandı gösterilir.</p>
              {Capacitor.isNativePlatform()?<button type="button" className="primary-button" onClick={()=>void (localRemindersEnabled?disableLocalReminders():enableLocalReminders())}>{localRemindersEnabled?'Bildirimleri kapat':'Android bildirimlerini etkinleştir'}</button>:<span className="tool-count">PWA · Uygulama içi bant</span>}
            </section>
            <section className="panel-card">
              <div className="panel-title"><div><h2>Yerel veri yedeği</h2><p>Hesaplar, işlemler, bütçeler, hedefler, kur kayıtları ve arşivlenmiş kayıtlar dahil.</p></div></div>
              <p className="budget-note">Yedek dosyası tüm finansal verilerini içerir. Android tablette paylaşım ekranından Dosyalar veya Drive seçerek kaydedebilirsin. Dosyayı herkese açık alanlarda paylaşma; COMPOUND yedeği kendiliğinden buluta göndermez.</p>
              <button className="primary-button" type="button" disabled={backupBusy} onClick={() => void downloadBackup()}>{backupBusy ? 'İşleniyor…' : 'Yedek oluştur / kaydet'}</button>
            </section>
            <section className="panel-card">
              <div className="panel-title"><div><h2>Veri bütünlüğü denetimi</h2><p>Hesap, işlem, kategori, ödeme, hedef ve kur bağlantılarını salt okunur biçimde kontrol et.</p></div></div>
              <p className="budget-note">Denetim hiçbir kaydı değiştirmez veya silmez. Bulduğu sorunları listeler; düzeltme işlemleri daha sonra açık onayınla yapılır.</p>
              <button className="subtle-button" type="button" disabled={auditBusy} onClick={() => void runDataAudit()}>{auditBusy ? "Veriler kontrol ediliyor…" : "Veri bütünlüğünü denetle"}</button>
              {auditReport && <>
                <div className="allocation-results">
                  <article className="allocation-result"><span>Kontrol edilen kayıt</span><b>{auditReport.recordsChecked}</b><small>{new Date(auditReport.checkedAt).toLocaleString("tr-TR")}</small></article>
                  <article className="allocation-result"><span>Hata</span><b>{auditReport.errors}</b><small>Giderilmesi gereken tutarsızlık</small></article>
                  <article className="allocation-result"><span>Uyarı</span><b>{auditReport.warnings}</b><small>İncelenmesi önerilen kayıt</small></article>
                </div>
                {auditReport.issues.length === 0
                  ? <p className="form-hint" role="status">Sorun bulunamadı. Yerel kayıtlar kontrol edilen kurallarla tutarlı görünüyor.</p>
                  : <div className="audit-issues">{auditReport.issues.map((issue, index) => <article className="audit-issue" key={issue.code + ":" + issue.recordId + ":" + index}>
                    <div><b>{issue.severity === "error" ? "Hata" : "Uyarı"} · {issue.message}</b><small>{issue.store}{issue.recordId ? " · " + issue.recordId : ""}</small></div>
                  </article>)}</div>}
              </>}
            </section>
            <section className="panel-card">
              <div className="panel-title"><div><h2>Yedekten geri yükle</h2><p>Önce dosya doğrulanır; veriler doğrulama tamamlanmadan değiştirilmez.</p></div></div>
              <input ref={backupInputRef} type="file" accept="application/json,.json" hidden onChange={event => void inspectBackup(event)} />
              <button className="subtle-button" type="button" disabled={backupBusy} onClick={() => backupInputRef.current?.click()}>{backupBusy ? 'Dosya kontrol ediliyor…' : 'Yedek dosyası seç'}</button>
              {backupFileName && <p className="form-hint">Seçilen dosya: {backupFileName}</p>}
              {pendingBackup && <div className="allocation-results">
                <article className="allocation-result"><span>Yedek kayıt sayısı</span><b>{Object.values(pendingBackup.data).reduce((sum, rows) => sum + rows.length, 0)}</b><small>{new Date(pendingBackup.exportedAt).toLocaleString('tr-TR')}</small></article>
                <article className="allocation-result"><span>Dosya sürümü</span><b>{pendingBackup.formatVersion}</b><small>Veri tabanı şeması {pendingBackup.databaseVersion}</small></article>
              </div>}
              {pendingBackup && <div className="form-actions">
                <button className="subtle-button" type="button" disabled={backupBusy} onClick={() => void applyBackup('merge')}>Mevcut verilerle birleştir</button>
                <button className="secondary-button" type="button" disabled={backupBusy} onClick={() => void applyBackup('replace')}>Mevcut veriyi değiştir</button>
              </div>}
              {backupMessage && <p className="form-hint" role="status">{backupMessage}</p>}
              <p className="budget-note">Birleştirme aynı kayıt ID'siyle karşılaşırsa hiçbir veri yazmadan durur. Değiştirme işlemi mevcut verilerin tamamını yedektekilerle değiştirir ve ayrıca onay ister.</p>
            </section>
          </>}
          {tab === 'growth' && !loading && (() => {
            let simulation: ReturnType<typeof simulateCompoundGrowth> = []
            let simulationError = ''
            try {
              const initial = parseMoneyInput(growthInitial || '0', 'TRY').minorUnits
              const monthly = parseMoneyInput(growthMonthly || '0', 'TRY').minorUnits
              simulation = simulateCompoundGrowth({ initialCapitalMinorUnits: initial, monthlyContributionMinorUnits: monthly, annualReturnPercent: Number(growthRate), years: Number(growthYears) })
            } catch (cause) { simulationError = cause instanceof Error ? cause.message : 'Simülasyon hesaplanamadı.' }
            const finalPoint = simulation[simulation.length - 1]
            const annualPoints = simulation.filter(point => point.month > 0 && point.month % 12 === 0)
            const maxBalance = Math.max(1, ...annualPoints.map(point => point.balanceMinorUnits))
            return <>
              <div className="section-heading section-heading-top"><div><h2>Sermayenin büyüme senaryosu</h2><p>Başlangıç paranı ve düzenli katkını zamana yayarak simüle et.</p></div></div>
              <div className="budget-note">TRY bazında varsayımsal hesap. Yıllık oran efektif getiri varsayımıdır; aylık eşdeğer oranla bileşik hesaplanır, katkılar her ay sonunda eklenir.</div>
              <form className="entry-form growth-form" onSubmit={event => event.preventDefault()}>
                <div className="form-row">
                  <label>Başlangıç sermayesi (TRY)<input inputMode="decimal" value={growthInitial} onChange={event => setGrowthInitial(event.target.value)} /></label>
                  <label>Aylık katkı (TRY)<input inputMode="decimal" value={growthMonthly} onChange={event => setGrowthMonthly(event.target.value)} /></label>
                </div>
                <div className="form-row">
                  <label>Varsayımsal yıllık getiri (%)<input type="number" min="0" max="100" step="0.1" value={growthRate} onChange={event => setGrowthRate(event.target.value)} /></label>
                  <label>Süre (yıl)<input type="number" min="1" max="60" step="1" value={growthYears} onChange={event => setGrowthYears(event.target.value)} /></label>
                </div>
                {simulationError && <p className="form-hint">{simulationError}</p>}
              </form>
              {finalPoint && <>
                <div className="allocation-results growth-results">
                  <article className="allocation-result"><span>Dönem sonu tahmini sermaye</span><b>{formatMoney(createMoney(finalPoint.balanceMinorUnits, 'TRY'))}</b><small>{growthYears} yıl sonunda</small></article>
                  <article className="allocation-result"><span>Toplam yatırılan</span><b>{formatMoney(createMoney(finalPoint.contributedMinorUnits, 'TRY'))}</b><small>Başlangıç + aylık katkılar</small></article>
                  <article className="allocation-result"><span>Varsayımsal getiri</span><b className="amount-positive">{formatMoney(createMoney(finalPoint.gainMinorUnits, 'TRY'))}</b><small>Vergi, ücret ve enflasyon hariç</small></article>
                  <article className="allocation-result"><span>Toplam katkı sayısı</span><b>{Number(growthYears) * 12}</b><small>Aylık, dönem sonunda</small></article>
                </div>
                <section className="panel-card growth-chart-card">
                  <div className="panel-title"><div><h2>Yıllık büyüme</h2><p>Her sütun ilgili yılın sonundaki tahmini bakiyeyi gösterir.</p></div></div>
                  <div className="growth-chart">{annualPoints.map(point => <div className="growth-column" key={point.month}><div className="growth-bar-wrap"><span className="growth-bar" style={{height: Math.max(2, point.balanceMinorUnits / maxBalance * 100) + '%'}} /></div><b>{formatMoney(createMoney(point.balanceMinorUnits, 'TRY'))}</b><small>{point.month / 12}. yıl</small></div>)}</div>
                </section>
              </>}
              <div className="budget-note growth-disclaimer">Bu bir tahmindir, getiri garantisi değildir. Gerçek yatırım getirileri değişken olabilir. Vergiler, komisyonlar, enflasyon ve para yatırma zamanlamasındaki farklılıklar hesaba katılmaz. Bu simülasyon gerçek hesaplarına veya sermaye hedeflerine veri yazmaz.</div>
            </>
          })()}

          {incomeAllocationPrompt && <div className="modal-backdrop" role="presentation">
            <section className="income-allocation-sheet" role="dialog" aria-modal="true" aria-labelledby="income-allocation-title">
              <div className="form-heading"><div><h3 id="income-allocation-title">Gelir dağılımı önerisi</h3><p>{incomeAllocationPrompt.title} · {formatMoney(incomeAllocationPrompt.amount)}</p></div><button type="button" className="icon-button" onClick={() => setIncomeAllocationPrompt(null)}><X size={17}/></button></div>
              {(() => {
                const due = obligations.filter(item => item.status === 'pending' && item.deleted_at === null && item.amount.currency === incomeAllocationPrompt.amount.currency && item.dueOn >= localDateString() && item.dueOn.slice(0, 7) === localMonthKey())
                const split = calculateIncomeAllocation(incomeAllocationPrompt.amount, due.map(item => item.amount), allocationRule ?? { spendingBasisPoints: 5000, emergencyBasisPoints: 2000, investmentBasisPoints: 3000 })
                return <>
                  <div className="allocation-results">
                    <article className="allocation-result"><span>Ödemelere ayrılan</span><b>{formatMoney(split.obligationsReserved)}</b></article>
                    <article className="allocation-result"><span>Harcama için kalan</span><b>{formatMoney(split.spending)}</b></article>
                    <article className="allocation-result"><span>Acil durum</span><b>{formatMoney(split.emergency)}</b></article>
                    <article className="allocation-result"><span>Yatırım</span><b>{formatMoney(split.investment)}</b></article>
                  </div>
                  {split.emergency.minorUnits > 0 && <label>Acil durum hedefi<select value={allocationEmergencyGoal} onChange={event => setAllocationEmergencyGoal(event.target.value)}><option value="">Hedef seç</option>{capitalGoals.filter(goal => goal.kind === 'emergency').map(goal => <option key={goal.id} value={goal.id}>{goal.name}</option>)}</select></label>}
                  {split.investment.minorUnits > 0 && <label>Yatırım hedefi<select value={allocationInvestmentGoal} onChange={event => setAllocationInvestmentGoal(event.target.value)}><option value="">Hedef seç</option>{capitalGoals.filter(goal => goal.kind === 'investment').map(goal => <option key={goal.id} value={goal.id}>{goal.name}</option>)}</select></label>}
                  <p className="field-hint">Bu yalnızca öneridir. Onaylarsan seçtiğin hedeflere transfer kayıtları tek bir atomik işlemle eklenir. Bankaya para gönderilmez.</p>
                  <div className="form-actions"><button type="button" className="secondary-button" onClick={() => setIncomeAllocationPrompt(null)}>Şimdi değil</button><button type="button" className="primary-button" onClick={() => void applyIncomeAllocationPrompt()}>Öneriyi uygula</button></div>
                </>
              })()}
            </section>
          </div>}

          <footer>COMPOUND <span>·</span> Kişisel finans, daha büyük bir resim.</footer>
        </div>
      </section>
    </main>
  )
}

function EmptyState({ icon, title, detail }: { icon: ReactNode; title: string; detail: string }) {
  return <div className="empty-state"><div className="empty-icon">{icon}</div><b>{title}</b><span>{detail}</span></div>
}

export default App
