import { useEffect, useState, useRef, useMemo, type ChangeEvent, type FormEvent } from 'react'
import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { buildCategoryLearningMap, matchCategoryRule, normalizeTitle, suggestCategory, type CategoryRule } from '../domain/categorization'
import { ArrowLeftRight, Bell, ChevronRight, CircleHelp, CreditCard, LayoutDashboard, Plus, Settings2, Wallet, X, Percent, Target, Repeat, TrendingUp, Menu, Coins, PieChart, Landmark, Gem } from 'lucide-react'
import { createMoney, formatMoney, getCurrencyFractionDigits, parseMoneyInput, type CurrencyCode } from '../domain/money'
import { parseExchangeRateInput, type ExchangeRate } from '../domain/exchange-rate'
import { newRecordMetadata } from '../domain/record'
import { type FinancialAccount, type AccountType } from '../domain/account'
import type { FinancialTransaction, TransactionKind } from '../domain/transaction'
import type { RecurringTransaction } from '../domain/recurring-transaction'
import { createInstallmentPlan } from '../domain/installment-plan'
import type { CategoryBudget } from '../domain/budget'
import { type CapitalGoal, type CapitalGoalKind } from '../domain/capital-goal'
import { calculateIncomeAllocation, type AllocationRule } from '../domain/allocation'
import { SYSTEM_CATEGORIES, type FinancialCategory, type CategoryKind } from '../domain/category'
import { localDateNoonIso, localDateString, localDateTimeString, localMonthKey } from '../domain/date'
import { calculateBudgetSpent } from '../domain/budget'
import { buildFinancialInsights } from '../domain/financial-insights'
import { paginate } from '../domain/transaction-filters'
import { useLocalReminders } from '../features/notifications/useLocalReminders'
import type { FinancialObligation } from '../domain/obligation'
import type { FinancialDebt, DebtRepayment } from '../domain/debt'
import type { AssetHolding, AssetValuation } from '../domain/asset'
import { IndexedDbAccountRepository } from '../infrastructure/database/account-repository'
import { IndexedDbTransactionRepository } from '../infrastructure/database/transaction-repository'
import { IndexedDbCategoryRuleRepository } from '../infrastructure/database/category-rule-repository'
import { IndexedDbBudgetRepository } from '../infrastructure/database/budget-repository'
import { useCategories } from '../features/categories/useCategories'
import { useTransactionFilters } from '../features/transactions/useTransactionFilters'
import { useFinancialData } from '../features/finance/useFinancialData'
import { useDashboardMetrics } from '../features/dashboard/useDashboardMetrics'
import { IndexedDbObligationRepository } from '../infrastructure/database/obligation-repository'
import { IndexedDbDebtRepository } from '../infrastructure/database/debt-repository'
import { IndexedDbAssetRepository } from '../infrastructure/database/asset-repository'
import { IndexedDbAllocationRepository } from '../infrastructure/database/allocation-repository'
import { IndexedDbCapitalGoalRepository } from '../infrastructure/database/capital-goal-repository'
import { IndexedDbRecurringTransactionRepository } from '../infrastructure/database/recurring-transaction-repository'
import { IndexedDbExchangeRateRepository } from '../infrastructure/database/exchange-rate-repository'
import { IndexedDbInstallmentReconciliationRepository } from '../infrastructure/database/installment-reconciliation-repository'
import { getInstallmentPaidMinorUnits } from '../domain/installment-plan'
import { fetchFrankfurterReferenceRates } from '../infrastructure/frankfurter-provider'
import { fetchSupportedMarketPrices, fetchCryptoMarketHistory, fetchMetalMarketHistory, searchCryptoMarkets, marketPriceToMinorUnits, supportedMarketCode } from '../infrastructure/market-price-provider'
import { createCompoundBackup, restoreCompoundBackup, validateCompoundBackup, type CompoundBackup } from '../infrastructure/backup'
import { auditLocalData, type DataAuditReport } from '../infrastructure/data-audit'
import { AccountsPanel } from '../features/accounts/AccountsPanel'
import { OverviewPanel } from '../features/dashboard/OverviewPanel'
import { TransactionEntrySheet } from '../features/transactions/TransactionEntrySheet'
import { getQuickExpenseAccountId, getQuickExpenseTitle } from '../features/transactions/quick-expense'
import { TransactionListPanel } from '../features/transactions/TransactionListPanel'
import { TransactionToolsPanel } from '../features/transactions/TransactionToolsPanel'
import { StatisticsPanel } from '../features/statistics/StatisticsPanel'
import { GrowthSimulatorPanel } from '../features/growth/GrowthSimulatorPanel'
import { RecurringTransactionsPanel } from '../features/recurring/RecurringTransactionsPanel'
import { useRecurringTransactions } from '../features/recurring/useRecurringTransactions'
import { CapitalGoalsPanel } from '../features/goals/CapitalGoalsPanel'
import { SettingsPanel } from '../features/settings/SettingsPanel'
import { BudgetPanel } from '../features/budgets/BudgetPanel'
import { ObligationsPanel } from '../features/obligations/ObligationsPanel'
import { DebtsPanel } from '../features/debts/DebtsPanel'
import { AssetsPanel } from '../features/assets/AssetsPanel'
import { AllocationPanel } from '../features/allocation/AllocationPanel'
import { ExchangeRatesPanel } from '../features/exchange/ExchangeRatesPanel'
import { IncomeAllocationPrompt } from '../features/allocation/IncomeAllocationPrompt'

type Tab = 'overview' | 'transactions' | 'statistics' | 'accounts' | 'exchange' | 'budgets' | 'obligations' | 'debts' | 'assets' | 'recurring' | 'allocation' | 'goals' | 'growth' | 'settings'
type EntryKind = TransactionKind
type NavSection = { id: string; label: string; icon: typeof LayoutDashboard; defaultTab: Tab; routes: Tab[] }

const nav: NavSection[] = [
  { id: 'overview', label: 'Genel Bakış', icon: LayoutDashboard, defaultTab: 'overview', routes: ['overview'] },
  { id: 'transactions', label: 'İşlemler', icon: ArrowLeftRight, defaultTab: 'transactions', routes: ['transactions'] },
  { id: 'wallet', label: 'Cüzdan & Varlıklar', icon: Wallet, defaultTab: 'accounts', routes: ['accounts', 'assets', 'exchange'] },
  { id: 'planning', label: 'Planlama', icon: Target, defaultTab: 'budgets', routes: ['budgets', 'allocation', 'goals', 'growth'] },
  { id: 'payments', label: 'Ödemeler', icon: CreditCard, defaultTab: 'obligations', routes: ['obligations', 'debts', 'recurring'] },
  { id: 'statistics', label: 'Analiz', icon: PieChart, defaultTab: 'statistics', routes: ['statistics'] }
]


const accountRepo = new IndexedDbAccountRepository()
const transactionRepo = new IndexedDbTransactionRepository()
const categoryRuleRepo = new IndexedDbCategoryRuleRepository()
const budgetRepo = new IndexedDbBudgetRepository()
const obligationRepo = new IndexedDbObligationRepository()
const debtRepo = new IndexedDbDebtRepository()
const assetRepo = new IndexedDbAssetRepository()
const allocationRepo = new IndexedDbAllocationRepository()
const capitalGoalRepo = new IndexedDbCapitalGoalRepository()
const recurringRepo = new IndexedDbRecurringTransactionRepository()
const exchangeRateRepo = new IndexedDbExchangeRateRepository()
const installmentReconciliationRepo = new IndexedDbInstallmentReconciliationRepository()

function App() {
  const { categories: customCategories, reloadCategories, saveCategory: persistCategory, archiveCategory: archiveCategoryRecord, mergeCategories } = useCategories()
  const [tab, setTab] = useState<Tab>('overview')
  const activeNavSection = nav.find(item => item.routes.includes(tab))
  const activeRoutes = activeNavSection?.routes ?? [tab]
  const [selectedDashboardAccountId, setSelectedDashboardAccountId] = useState('')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [growthInitial, setGrowthInitial] = useState('100.000')
  const [growthMonthly, setGrowthMonthly] = useState('5.000')
  const [growthRate, setGrowthRate] = useState('10')
  const [growthInflation, setGrowthInflation] = useState('20')
  const [growthInflationMode, setGrowthInflationMode] = useState<'tcmb' | 'manual'>('tcmb')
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
  const [savingTransaction, setSavingTransaction] = useState(false)
  const [quickAddMode, setQuickAddMode] = useState(false)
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

  const { accounts, exchangeRates, transactions, debts, assetHoldings, assetValuations, budgets, obligations, allocationRule, setAllocationRule, capitalGoals, recurringItems, loading, reload } = useFinancialData(reloadCategories, setError)

  const recurring = useRecurringTransactions({ accounts, recurringItems, loading, reload, setError })

  useEffect(() => { void reload() }, [reload])
  useEffect(() => { void categoryRuleRepo.findActive().then(setCategoryRules).catch(() => setError('Kategorilendirme kuralları okunamadı.')) }, [])

  useEffect(() => {
    if (!allocationRule) return
    setSpendingPercent((allocationRule.spendingBasisPoints / 100).toString())
    setEmergencyPercent((allocationRule.emergencyBasisPoints / 100).toString())
    setInvestmentPercent((allocationRule.investmentBasisPoints / 100).toString())
  }, [allocationRule])

  const {
    consolidatedNetWorth, netWorth, totalCardDebt, tryPosition, spendablePositions,
    monthPrefix, monthTransactions, monthIncome, monthExpense, monthSavingsRate,
    netWorthHistory, forecastRows, forecastTotals, cashflowForecast, nextIncome, dailySpendable
  } = useDashboardMetrics(accounts, transactions, exchangeRates, obligations, recurringItems, debts, assetHoldings, assetValuations)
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
    staleCurrencies: consolidatedNetWorth.staleCurrencies,
    missingAssets: consolidatedNetWorth.missingAssets,
    staleAssets: consolidatedNetWorth.staleAssets
  }), [spendablePositions, cashflowForecast, budgets, customCategories, transactions, monthIncome, monthExpense, monthSavingsRate, consolidatedNetWorth.missingCurrencies, consolidatedNetWorth.staleCurrencies, consolidatedNetWorth.missingAssets, consolidatedNetWorth.staleAssets])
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
  const {enabled:localRemindersEnabled,status:localReminderStatus,enable:enableLocalReminders,disable:disableLocalReminders,inAppReminders,daysBefore:reminderDaysBefore,reminderTime,updateDaysBefore:updateReminderDaysBefore,updateReminderTime}=useLocalReminders(notificationReminders,budgetNotificationWarnings)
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
    if (savingTransaction) return
    setSavingTransaction(true)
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
        title: entryTitle.trim() || (quickAddMode ? getQuickExpenseTitle(entryCategory, customCategories) : ''),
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
    } finally {
      setSavingTransaction(false)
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
    const target = transaction.installmentPlan.installments[index]
    const matchedAmount = getInstallmentPaidMinorUnits(target)
    if (status === 'paid' && target.payments?.length && matchedAmount < target.amountMinorUnits) {
      setError('Kısmi transfer eşleştirmesi bulunan taksit, kalan tutar ödenmeden tamamen ödendi işaretlenemez.')
      return
    }
    if (status === 'pending' && matchedAmount === target.amountMinorUnits && matchedAmount > 0) {
      setError('Bu taksit gerçek bir kart transferiyle tamamen eşleştirilmiş. Önce eşleşmeyi kaldır.')
      return
    }
    const installments = transaction.installmentPlan.installments.map((item, itemIndex) => itemIndex === index ? { ...item, status, paidAt: status === 'paid' ? new Date().toISOString() : null } : item)
    await transactionRepo.save({ ...transaction, installmentPlan: { ...transaction.installmentPlan, installments }, updated_at: new Date().toISOString() })
    await reload()
  }

  async function reconcileInstallmentPayment(payment: FinancialTransaction) {
    const result = await installmentReconciliationRepo.reconcilePayment(payment.id)
    await reload()
    return result
  }

  async function unreconcileInstallmentPayment(payment: FinancialTransaction) {
    const count = await installmentReconciliationRepo.unreconcilePayment(payment.id)
    await reload()
    return count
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

  function openQuickExpense() {
    const quickAccountId = getQuickExpenseAccountId(accounts, transactions)
    if (!quickAccountId) {
      setTab('accounts')
      setShowAccountForm(true)
      setError('Hızlı harcama eklemek için önce nakit veya banka hesabı oluştur.')
      return
    }
    setEditingTransactionId(null)
    setQuickAddMode(true)
    setEntryKind('expense')
    setEntryDate(localDateString())
    setEntryTitle('')
    setEntryAmount('')
    setEntryAccount(quickAccountId)
    setEntryDestination('')
    setEntryCategory('')
    setEntryTags('')
    setEntrySplitEnabled(false)
    setEntrySplitCategory('')
    setEntrySplitAmount('')
    setInstallmentEnabled(false)
    setError('')
    setShowTransactionForm(true)
    setShowAccountForm(false)
    setTab('transactions')
  }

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
            return <button key={item.id} title={item.label} aria-label={item.label} className={item.routes.includes(tab) ? 'nav-item active' : 'nav-item'} onClick={() => { setTab(item.defaultTab); setError(''); setMobileMenuOpen(false) }}><Icon size={18} strokeWidth={1.8} /><span>{item.label}</span></button>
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
          <div className="breadcrumb">Finansal kontrol <ChevronRight size={14} /><b>{tab === 'settings' ? 'Ayarlar' : activeNavSection?.label}</b></div>
          <div className="top-actions"><button className="icon-button" aria-label="Yardım"><CircleHelp size={18} /></button><button className="icon-button" aria-label="Bildirimler"><Bell size={18} /></button><span className="avatar">L</span></div>
        </header>

        <div className="content">
          <div className="page-heading">
            <div><p className="eyebrow">{today}</p><h1>{tab === 'overview' ? 'Finansal genel bakış' : tab === 'settings' ? 'Ayarlar' : activeNavSection?.label}</h1><p className="subheading">Paranın kontrolü sende. Büyük resim her zaman net.</p></div>
            {tab === 'overview' && <button className="primary-button" onClick={openNewTransaction}><Plus size={17} /> Yeni işlem</button>}
          </div>

          {error && <div className="error-banner" role="alert">{error}<button onClick={() => setError('')} aria-label="Uyarıyı kapat"><X size={15} /></button></div>}
          {loading ? <div className="panel-card loading-panel">Yerel finans verileri yükleniyor…</div> : null}

          {activeRoutes.includes('overview') && !loading && <OverviewPanel
            metrics={{consolidatedNetWorth, netWorth, totalCardDebt, tryPosition, spendablePositions, monthPrefix, monthTransactions, monthIncome, monthExpense, monthSavingsRate, netWorthHistory, forecastRows, forecastTotals, cashflowForecast, nextIncome, dailySpendable}}
            accounts={accounts}
            transactions={transactions}
            capitalGoals={capitalGoals}
            categories={customCategories}
            financialInsights={financialInsights}
            recentTransactions={recent}
            inAppReminders={inAppReminders}
            showInAppReminders={!Capacitor.isNativePlatform()}
            onOpenTransactions={() => setTab('transactions')}
            onQuickExpense={openQuickExpense}
            selectedBalanceAccountId={selectedDashboardAccountId}
            onBalanceAccountChange={setSelectedDashboardAccountId}
            onOpenGoals={() => setTab('goals')}
            onDeleteTransaction={deleteTransaction}
            onEditTransaction={editTransaction}
          />}
 
          {activeRoutes.includes('exchange') && !loading && <ExchangeRatesPanel
            exchangeRates={exchangeRates}
            baseCurrency={rateBaseCurrency}
            setBaseCurrency={setRateBaseCurrency}
            quoteCurrency={rateQuoteCurrency}
            setQuoteCurrency={setRateQuoteCurrency}
            rateValue={rateValue}
            setRateValue={setRateValue}
            effectiveAt={rateEffectiveAt}
            setEffectiveAt={setRateEffectiveAt}
            sourceLabel={rateSourceLabel}
            setSourceLabel={setRateSourceLabel}
            onSubmit={saveExchangeRate}
            syncing={rateSyncing}
            syncMessage={rateSyncMessage}
            onSync={() => void syncReferenceRates()}
            onDelete={id => void deleteExchangeRate(id)}
          />}

          {activeRoutes.includes('accounts') && !loading && <AccountsPanel
            accounts={accounts}
            transactions={transactions}
            showAccountForm={showAccountForm}
            onToggleAccountForm={() => { setShowAccountForm(value => !value); setShowTransactionForm(false) }}
            onCloseAccountForm={() => setShowAccountForm(false)}
            onSubmit={saveAccount}
            accountName={accountName}
            onAccountNameChange={setAccountName}
            accountType={accountType}
            onAccountTypeChange={setAccountType}
            accountCurrency={accountCurrency}
            onAccountCurrencyChange={setAccountCurrency}
            accountOpening={accountOpening}
            onAccountOpeningChange={setAccountOpening}
            cardClosingDay={cardClosingDay}
            onCardClosingDayChange={setCardClosingDay}
            cardDueDay={cardDueDay}
            onCardDueDayChange={setCardDueDay}
            cardMinimumPercent={cardMinimumPercent}
            onCardMinimumPercentChange={setCardMinimumPercent}
            onRestore={id => void restoreAccount(id)}
            onArchive={id => void deleteAccount(id)}
            onDeletePermanently={permanentlyDeleteAccount}
            onSaveTransaction={async item => { await transactionRepo.save(item); await reload() }}
            onArchiveAccount={async id => { await accountRepo.archive(id); await reload() }}
            onUnarchiveAccount={async id => { await accountRepo.unarchive(id); await reload() }}
          />}

          {activeRoutes.includes('transactions') && !loading && <>
            <div className="section-heading section-heading-top"><div><h2>İşlem geçmişi</h2><p>Gelir ve giderlerini kaydet, nakit akışını izle.</p></div><button className="primary-button" onClick={openNewTransaction}><Plus size={16} /> İşlem ekle</button></div>
            <TransactionEntrySheet
              accounts={accounts}
              transactions={transactions}
              categories={customCategories}
              recentTitles={recentTitles}
              show={showTransactionForm}
              editingId={editingTransactionId}
              quickAddMode={quickAddMode}
              onQuickAddModeChange={setQuickAddMode}
              kind={entryKind}
              onKindChange={value => { setEntryKind(value); setEntryCategory('') }}
              amount={entryAmount}
              onAmountChange={setEntryAmount}
              accountId={entryAccount}
              onAccountChange={setEntryAccount}
              title={entryTitle}
              onTitleChange={setEntryTitle}
              categoryId={entryCategory}
              onCategoryChange={setEntryCategory}
              categorySuggestion={categorySuggestion}
              onSaveCategoryRule={() => void saveCategoryAutomationRule()}
              onRepeatLast={() => {
                const last = transactions[0]
                if (!last) return
                setEntryTitle(last.title)
                setEntryAmount(String(last.amount.minorUnits / (10 ** getCurrencyFractionDigits(last.amount.currency))).replace('.', ','))
                setEntryAccount(last.accountId)
                setEntryKind(last.kind)
                setQuickAddMode(last.kind !== 'transfer')
                setEntryDestination(last.destinationAccountId ?? '')
                setEntryCategory(last.splits?.[0]?.categoryId ?? last.categoryId ?? '')
                setEntryTags((last.tags ?? []).join(', '))
                setEntrySplitEnabled(Boolean(last.splits?.length))
                setEntrySplitCategory(last.splits?.[1]?.categoryId ?? '')
                setEntrySplitAmount(last.splits?.[1] ? String(last.splits[1].amountMinorUnits / (10 ** getCurrencyFractionDigits(last.amount.currency))).replace('.', ',') : '')
              }}
              splitEnabled={entrySplitEnabled}
              onSplitEnabledChange={setEntrySplitEnabled}
              splitCategoryId={entrySplitCategory}
              onSplitCategoryChange={setEntrySplitCategory}
              splitAmount={entrySplitAmount}
              onSplitAmountChange={setEntrySplitAmount}
              tags={entryTags}
              onTagsChange={setEntryTags}
              installmentEnabled={installmentEnabled}
              onInstallmentEnabledChange={setInstallmentEnabled}
              installmentCount={installmentCount}
              onInstallmentCountChange={setInstallmentCount}
              installmentFirstDueOn={installmentFirstDueOn}
              onInstallmentFirstDueOnChange={setInstallmentFirstDueOn}
              destinationAccountId={entryDestination}
              onDestinationChange={setEntryDestination}
              date={entryDate}
              onDateChange={setEntryDate}
              onClose={() => setShowTransactionForm(false)}
              onSubmit={saveTransaction}
              saving={savingTransaction}
            />

            <TransactionListPanel
              transactionsExist={transactions.length > 0}
              accounts={accounts}
              categories={customCategories}
              pageItems={transactionPageResult.items}
              filteredCount={filteredTransactions.length}
              page={transactionPageResult.page}
              totalPages={transactionPageResult.totalPages}
              search={transactionSearch}
              onSearchChange={value => { setTransactionSearch(value); setTransactionPage(1) }}
              kindFilter={transactionKindFilter}
              onKindFilterChange={value => { setTransactionKindFilter(value); setTransactionPage(1) }}
              accountFilter={transactionAccountFilter}
              onAccountFilterChange={value => { setTransactionAccountFilter(value); setTransactionPage(1) }}
              fromDate={transactionFromDate}
              onFromDateChange={value => { setTransactionFromDate(value); setTransactionPage(1) }}
              toDate={transactionToDate}
              onToDateChange={value => { setTransactionToDate(value); setTransactionPage(1) }}
              amountCurrency={transactionAmountCurrency}
              onAmountCurrencyChange={value => { setTransactionAmountCurrency(value); setTransactionPage(1) }}
              minimumAmount={transactionMinAmount}
              onMinimumAmountChange={value => { setTransactionMinAmount(value); setTransactionPage(1) }}
              maximumAmount={transactionMaxAmount}
              onMaximumAmountChange={value => { setTransactionMaxAmount(value); setTransactionPage(1) }}
              onPageChange={setTransactionPage}
              onDelete={deleteTransaction}
              onEdit={editTransaction}
            />
            <TransactionToolsPanel
              accounts={accounts}
              transactions={transactions}
              categories={customCategories}
              rules={categoryRules}
              onImport={async items => { await transactionRepo.importBatch(items); await reload() }}
              onUndoImport={async batchId => { const count = await transactionRepo.undoImportBatch(batchId); await reload(); return count }}
              onSaveTransaction={async item => { await transactionRepo.save(item); await reload() }}
              onArchiveAccount={async id => { await accountRepo.archive(id); await reload() }}
              onUnarchiveAccount={async id => { await accountRepo.unarchive(id); await reload() }}
              onCreateRecurring={async suggestion => {
                const matchingTransactions = transactions.filter(item => suggestion.transactionIds.includes(item.id)).sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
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
              }}
              unassignedExpenses={unassignedExpenses}
              unassignedIncomes={unassignedIncomes}
              bulkExpenseCategory={bulkExpenseCategory}
              onBulkExpenseCategoryChange={setBulkExpenseCategory}
              bulkIncomeCategory={bulkIncomeCategory}
              onBulkIncomeCategoryChange={setBulkIncomeCategory}
              onApplyBulkCategory={(items, categoryId) => void applyBulkCategory(items, categoryId)}
              retroactiveRule={retroactiveRule}
              retroactiveMatches={retroactiveMatches}
              onDismissRetroactiveRule={() => setRetroactiveRule(null)}
              onApplyRetroactiveRule={() => void applyRetroactiveRule()}
              showCategoryForm={showCategoryForm}
              editingCategoryId={editingCategoryId}
              onToggleCategoryForm={toggleCategoryForm}
              categoryName={categoryName}
              onCategoryNameChange={setCategoryName}
              categoryKind={categoryKind}
              onCategoryKindChange={value => { setCategoryKind(value); setCategoryParentId('') }}
              categoryParentId={categoryParentId}
              onCategoryParentChange={setCategoryParentId}
              categoryColor={categoryColor}
              onCategoryColorChange={setCategoryColor}
              categoryIcon={categoryIcon}
              onCategoryIconChange={setCategoryIcon}
              onSubmitCategory={saveCategory}
              onEditCategory={editCategory}
              onMergeCategory={id => void mergeCategory(id)}
              onArchiveCategory={id => void deleteCategory(id)}
            />
          </>}


          {activeRoutes.includes('statistics') && !loading && <StatisticsPanel transactions={transactions} categories={customCategories} />}

          {activeRoutes.includes('recurring') && !loading && <RecurringTransactionsPanel
            accounts={accounts}
            categories={customCategories}
            recurringItems={recurringItems}
            dueRecurringItems={dueRecurringItems}
            forecastCount={forecastRows.length}
            forecastTotals={forecastTotals}
            showForm={recurring.showForm}
            editingId={recurring.editingId}
            title={recurring.title}
            amount={recurring.amount}
            accountId={recurring.accountId}
            kind={recurring.kind}
            destinationAccountId={recurring.destinationAccountId}
            autoPost={recurring.autoPost}
            categoryId={recurring.categoryId}
            frequency={recurring.frequency}
            interval={recurring.interval}
            startDate={recurring.startDate}
            endDate={recurring.endDate}
            onAdd={recurring.openNewForm}
            onCloseForm={recurring.closeForm}
            onSubmit={recurring.save}
            onTitleChange={recurring.setTitle}
            onAmountChange={recurring.setAmount}
            onAccountChange={recurring.setAccountId}
            onKindChange={recurring.setKind}
            onDestinationChange={recurring.setDestinationAccountId}
            onAutoPostChange={recurring.setAutoPost}
            onCategoryChange={recurring.setCategoryId}
            onFrequencyChange={recurring.setFrequency}
            onIntervalChange={recurring.setInterval}
            onStartDateChange={recurring.setStartDate}
            onEndDateChange={recurring.setEndDate}
            onRecordAllDue={() => void recurring.recordAllDue(dueRecurringItems)}
            onRecord={recurring.record}
             recordingId={recurring.recordingId}
             recordAmount={recurring.recordAmount}
             recordDate={recurring.recordDate}
             onRecordDateChange={recurring.setRecordDate}
             onRecordAmountChange={recurring.setRecordAmount}
             onConfirmRecord={item => void recurring.confirmRecord(item)}
             onCancelRecord={recurring.cancelRecord}
            onSkip={item => void recurring.skip(item)}
            onEdit={recurring.edit}
            onToggle={item => void recurring.toggle(item)}
            onDelete={id => void recurring.remove(id)}
          />}

          {activeRoutes.includes('obligations') && !loading && <ObligationsPanel
            accounts={accounts}
            transactions={transactions}
            obligations={obligations}
            forecastRows={forecastRows}
            showForm={showObligationForm}
            title={obligationTitle}
            amount={obligationAmount}
            currency={obligationCurrency}
            dueOn={obligationDueOn}
            accountId={obligationAccount}
            onToggleForm={() => setShowObligationForm(value => !value)}
            onCloseForm={() => setShowObligationForm(false)}
            onSubmit={saveObligation}
            onTitleChange={setObligationTitle}
            onAmountChange={setObligationAmount}
            onCurrencyChange={setObligationCurrency}
            onDueOnChange={setObligationDueOn}
            onAccountChange={setObligationAccount}
            onUpdateInstallment={(transaction, index, status) => void updateInstallmentStatus(transaction, index, status)}
            onReconcileInstallmentPayment={reconcileInstallmentPayment}
            onUnreconcileInstallmentPayment={unreconcileInstallmentPayment}
            onUpdateObligation={(item, status) => void updateObligationStatus(item, status)}
            onDeleteObligation={id => void deleteObligation(id)}
            onSaveTransaction={async item => { await transactionRepo.save(item); await reload() }}
            onArchiveAccount={async id => { await accountRepo.archive(id); await reload() }}
            onUnarchiveAccount={async id => { await accountRepo.unarchive(id); await reload() }}
          />}

          {activeRoutes.includes('debts') && !loading && <DebtsPanel
            debts={debts}
            accounts={accounts}
            categories={customCategories}
            onCreate={async (debt: FinancialDebt, origin: FinancialTransaction) => {
              await debtRepo.createWithOrigination(debt, origin)
              await reload()
            }}
            onRepay={async (debt: FinancialDebt, repayment: DebtRepayment, transaction: FinancialTransaction) => {
              await debtRepo.saveWithRepayment(debt, repayment, transaction)
              await reload()
            }}
          />}

          {activeRoutes.includes('assets') && !loading && <AssetsPanel
            holdings={assetHoldings}
            valuations={assetValuations}
            exchangeRates={exchangeRates}
            onCreate={async (holding: AssetHolding, valuation: AssetValuation) => {
              await assetRepo.createWithValuation(holding, valuation)
              await reload()
            }}
            onAddValuation={async (valuation: AssetValuation) => {
              await assetRepo.addValuation(valuation)
              await reload()
            }}
            onArchive={async (id: string) => {
              await assetRepo.archiveHolding(id)
              await reload()
            }}
            onSearchCrypto={async (query: string) => searchCryptoMarkets(query)}
            onFetchMetalHistory={async (symbol: 'xau' | 'silver') => fetchMetalMarketHistory(symbol)}
            onFetchCryptoHistory={async (instrumentId: string) => fetchCryptoMarketHistory(instrumentId)}
            onFetchMarketPrice={async (instrumentCode: string) => {
              const code = supportedMarketCode(instrumentCode)
              if (!code) return null
              const prices = await fetchSupportedMarketPrices([code])
              return prices.find(item => item.instrumentCode === code) ?? null
            }}
            onRefreshPrices={async () => {
              const supported = assetHoldings.filter(item => item.deleted_at === null && supportedMarketCode(item.instrumentCode))
              if (!supported.length) throw new Error('Otomatik fiyat desteği olan bir varlık bulunamadı. Şimdilik BTC, ETH, SOL, 24 ayar gram altın ve gram gümüş destekleniyor.')
              const codes = [...new Set(supported.map(item => supportedMarketCode(item.instrumentCode) as string))]
              const prices = await fetchSupportedMarketPrices(codes)
              const latestByHolding = (holdingId: string) => assetValuations.filter(item => item.deleted_at === null && item.holdingId === holdingId).sort((a,b) => b.effectiveAt.localeCompare(a.effectiveAt))[0]
              let updated = 0
              for (const holding of supported) {
                const latest = latestByHolding(holding.id)
                const code = supportedMarketCode(holding.instrumentCode)
                const price = prices.find(item => item.instrumentCode === code)
                if (!latest || !price) continue
                const nextMinorUnits = marketPriceToMinorUnits(price.price)
                if (latest.unitPrice.currency === price.currency && latest.unitPrice.minorUnits === nextMinorUnits) continue
                await assetRepo.addValuation({
                  ...newRecordMetadata(), holdingId: holding.id, quantityScaled: latest.quantityScaled,
                  unitPrice: { minorUnits: nextMinorUnits, currency: price.currency },
                  effectiveAt: price.observedAt, sourceLabel: price.source
                })
                updated++
              }
              await reload()
              return updated
            }}
          />}

          {activeRoutes.includes('budgets') && !loading && <BudgetPanel
            budgets={budgets}
            transactions={transactions}
            categories={customCategories}
            monthPrefix={monthPrefix}
            showForm={showBudgetForm}
            editingBudgetId={editingBudgetId}
            categoryId={budgetCategory}
            amount={budgetAmount}
            includeDescendants={budgetIncludeDescendants}
            onStartCreate={() => { setEditingBudgetId(null); setBudgetAmount(''); setBudgetIncludeDescendants(false); setShowBudgetForm(value => !value) }}
            onCloseForm={() => { setShowBudgetForm(false); setEditingBudgetId(null); setBudgetIncludeDescendants(false) }}
            onSubmit={saveBudget}
            onCategoryChange={setBudgetCategory}
            onAmountChange={setBudgetAmount}
            onIncludeDescendantsChange={setBudgetIncludeDescendants}
            onEdit={editBudget}
            onDelete={id => void deleteBudget(id)}
            onApplySuggestion={(categoryId, amountMinorUnits, currency) => {
              void (async () => {
                try {
                  const now = new Date()
                  await budgetRepo.save({ ...newRecordMetadata(now), categoryId, amount: createMoney(amountMinorUnits, currency), period: 'monthly', startsOn: localMonthKey(now) + '-01', includeDescendants: false })
                  await reload()
                } catch (cause) {
                  setError(cause instanceof Error ? cause.message : 'Bütçe önerisi uygulanamadı.')
                }
              })()
            }}
          />}

          {activeRoutes.includes('allocation') && !loading && <AllocationPanel
            accounts={accounts}
            transactions={transactions}
            obligations={obligations}
            capitalGoals={capitalGoals}
            monthPrefix={monthPrefix}
            monthIncome={monthIncome}
            allocationRule={allocationRule}
            spendingPercent={spendingPercent}
            emergencyPercent={emergencyPercent}
            investmentPercent={investmentPercent}
            allocationAmount={allocationAmount}
            allocationSourceAccount={allocationSourceAccount}
            allocationEmergencyGoal={allocationEmergencyGoal}
            allocationInvestmentGoal={allocationInvestmentGoal}
            onSpendingPercentChange={setSpendingPercent}
            onEmergencyPercentChange={setEmergencyPercent}
            onInvestmentPercentChange={setInvestmentPercent}
            onAllocationAmountChange={setAllocationAmount}
            onSourceAccountChange={setAllocationSourceAccount}
            onEmergencyGoalChange={setAllocationEmergencyGoal}
            onInvestmentGoalChange={setAllocationInvestmentGoal}
            onSaveRule={saveAllocationRule}
            onExecuteAllocation={executeAllocation}
          />}

          {activeRoutes.includes('goals') && !loading && <CapitalGoalsPanel
            goals={capitalGoals}
            accounts={accounts}
            transactions={transactions}
            showForm={showGoalForm}
            editingGoalId={editingGoalId}
            name={goalName}
            kind={goalKind}
            target={goalTarget}
            accountId={goalAccountId}
            targetDate={goalTargetDate}
            onStartCreate={() => { setEditingGoalId(null); setGoalName(''); setGoalKind('emergency'); setGoalTarget(''); setGoalAccountId(''); setGoalTargetDate(''); setShowGoalForm(value => !value) }}
            onCloseForm={() => { setShowGoalForm(false); setEditingGoalId(null) }}
            onSubmit={saveCapitalGoal}
            onNameChange={setGoalName}
            onKindChange={setGoalKind}
            onTargetChange={setGoalTarget}
            onAccountChange={setGoalAccountId}
            onTargetDateChange={setGoalTargetDate}
            onEdit={editCapitalGoal}
            onDelete={id => void deleteCapitalGoal(id)}
            onCreateRecurring={(goal, monthlyMinorUnits, account) => {
              const source = accounts.find(item => item.id !== account.id && item.type !== 'credit' && item.archivedAt == null && item.openingBalance.currency === goal.target.currency)
              if (!source) { setError('Bu hedef için aynı para biriminde ayrı bir kaynak hesap gerekli.'); return }
              const todayKey = localDateString()
              const [, month, day] = todayKey.split('-').map(Number)
              const template: RecurringTransaction = {
                ...newRecordMetadata(), title: goal.name + ' · aylık hedef katkısı', kind: 'transfer',
                amount: createMoney(monthlyMinorUnits, goal.target.currency), accountId: source.id,
                destinationAccountId: account.id, categoryId: null, autoPost: false, frequency: 'monthly',
                interval: 1, nextDueOn: todayKey, anchorDay: day, anchorMonth: month,
                endDate: goal.targetDate, status: 'active',
                note: 'Sermaye hedefinin kalan tutarına göre önerilen aylık transfer. Otomatik kayıt kapalı.'
              }
              void (async () => {
                try {
                  await recurringRepo.save(template)
                  await reload()
                  setError('Aylık hedef katkısı için tekrarlayan transfer şablonu oluşturuldu. Otomatik kayıt kapalı.')
                } catch (cause) {
                  setError(cause instanceof Error ? cause.message : 'Şablon oluşturulamadı.')
                }
              })()
            }}
          />}

          {tab === 'settings' && !loading && <SettingsPanel
            localReminderStatus={localReminderStatus}
            localRemindersEnabled={localRemindersEnabled}
            isNativePlatform={Capacitor.isNativePlatform()}
            onToggleReminders={() => void (localRemindersEnabled ? disableLocalReminders() : enableLocalReminders())}
            reminderDaysBefore={reminderDaysBefore}
            reminderTime={reminderTime}
            onReminderDaysBeforeChange={updateReminderDaysBefore}
            onReminderTimeChange={updateReminderTime}
            backupBusy={backupBusy}
            onDownloadBackup={() => void downloadBackup()}
            auditBusy={auditBusy}
            auditReport={auditReport}
            onRunAudit={() => void runDataAudit()}
            backupInputRef={backupInputRef}
            onInspectBackup={event => void inspectBackup(event)}
            backupFileName={backupFileName}
            pendingBackup={pendingBackup}
            onApplyBackup={mode => void applyBackup(mode)}
            backupMessage={backupMessage}
          />}
          {activeRoutes.includes('growth') && !loading && <details className="advanced-planning-section"><summary>Uzun vadeli büyüme simülasyonu <span>İsteğe bağlı senaryo aracı</span></summary>
            <GrowthSimulatorPanel
            initial={growthInitial}
            setInitial={setGrowthInitial}
            monthly={growthMonthly}
            setMonthly={setGrowthMonthly}
            annualRate={growthRate}
            setAnnualRate={setGrowthRate}
            years={growthYears}
            setYears={setGrowthYears}
            annualInflation={growthInflation}
            setAnnualInflation={setGrowthInflation}
            inflationMode={growthInflationMode}
            setInflationMode={setGrowthInflationMode}
          />
          </details>}

          {incomeAllocationPrompt && <IncomeAllocationPrompt
            transaction={incomeAllocationPrompt}
            obligations={obligations}
            allocationRule={allocationRule}
            capitalGoals={capitalGoals}
            emergencyGoalId={allocationEmergencyGoal}
            investmentGoalId={allocationInvestmentGoal}
            onEmergencyGoalChange={setAllocationEmergencyGoal}
            onInvestmentGoalChange={setAllocationInvestmentGoal}
            onDismiss={() => setIncomeAllocationPrompt(null)}
            onApply={() => void applyIncomeAllocationPrompt()}
          />}

          <footer>COMPOUND <span>·</span> Kişisel finans, daha büyük bir resim.</footer>
        </div>
      </section>
    </main>
  )
}

export default App
