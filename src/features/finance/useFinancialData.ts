import { useCallback, useState } from 'react'
import type { FinancialAccount } from '../../domain/account'
import type { AllocationRule } from '../../domain/allocation'
import type { CategoryBudget } from '../../domain/budget'
import type { CapitalGoal } from '../../domain/capital-goal'
import type { ExchangeRate } from '../../domain/exchange-rate'
import type { FinancialObligation } from '../../domain/obligation'
import type { RecurringTransaction } from '../../domain/recurring-transaction'
import type { FinancialTransaction } from '../../domain/transaction'
import type { FinancialDebt } from '../../domain/debt'
import type { AssetHolding, AssetValuation } from '../../domain/asset'
import { IndexedDbAssetRepository } from '../../infrastructure/database/asset-repository'
import { IndexedDbDebtRepository } from '../../infrastructure/database/debt-repository'
import { IndexedDbAccountRepository } from '../../infrastructure/database/account-repository'
import { IndexedDbAllocationRepository } from '../../infrastructure/database/allocation-repository'
import { IndexedDbBudgetRepository } from '../../infrastructure/database/budget-repository'
import { IndexedDbCapitalGoalRepository } from '../../infrastructure/database/capital-goal-repository'
import { IndexedDbExchangeRateRepository } from '../../infrastructure/database/exchange-rate-repository'
import { IndexedDbObligationRepository } from '../../infrastructure/database/obligation-repository'
import { IndexedDbRecurringTransactionRepository } from '../../infrastructure/database/recurring-transaction-repository'
import { IndexedDbTransactionRepository } from '../../infrastructure/database/transaction-repository'

const accountRepository = new IndexedDbAccountRepository()
const allocationRepository = new IndexedDbAllocationRepository()
const budgetRepository = new IndexedDbBudgetRepository()
const capitalGoalRepository = new IndexedDbCapitalGoalRepository()
const exchangeRateRepository = new IndexedDbExchangeRateRepository()
const obligationRepository = new IndexedDbObligationRepository()
const recurringRepository = new IndexedDbRecurringTransactionRepository()
const transactionRepository = new IndexedDbTransactionRepository()
const debtRepository = new IndexedDbDebtRepository()
const assetRepository = new IndexedDbAssetRepository()

export function useFinancialData(
  reloadCategories: () => Promise<void>,
  onError: (message: string) => void
) {
  const [accounts, setAccounts] = useState<FinancialAccount[]>([])
  const [exchangeRates, setExchangeRates] = useState<ExchangeRate[]>([])
  const [transactions, setTransactions] = useState<FinancialTransaction[]>([])
  const [debts, setDebts] = useState<FinancialDebt[]>([])
  const [assetHoldings, setAssetHoldings] = useState<AssetHolding[]>([])
  const [assetValuations, setAssetValuations] = useState<AssetValuation[]>([])
  const [budgets, setBudgets] = useState<CategoryBudget[]>([])
  const [obligations, setObligations] = useState<FinancialObligation[]>([])
  const [allocationRule, setAllocationRule] = useState<AllocationRule | null>(null)
  const [capitalGoals, setCapitalGoals] = useState<CapitalGoal[]>([])
  const [recurringItems, setRecurringItems] = useState<RecurringTransaction[]>([])
  const [loading, setLoading] = useState(true)

  const reload = useCallback(async () => {
    try {
      const [nextAccounts, nextTransactions, nextBudgets, nextObligations, nextAllocationRules, nextCapitalGoals, nextRecurringItems, nextExchangeRates, nextDebts, nextAssetHoldings, nextAssetValuations] = await Promise.all([
        accountRepository.findAll(),
        transactionRepository.findActive(),
        budgetRepository.findActive(),
        obligationRepository.findActive(),
        allocationRepository.findActive(),
        capitalGoalRepository.findActive(),
        recurringRepository.findActive(),
        exchangeRateRepository.findActive(),
        debtRepository.findActive(),
        assetRepository.findActive(),
        assetRepository.findValuations()
      ])
      await reloadCategories()
      setAccounts(nextAccounts)
      setExchangeRates(nextExchangeRates)
      setTransactions(nextTransactions)
      setDebts(nextDebts)
      setAssetHoldings(nextAssetHoldings)
      setAssetValuations(nextAssetValuations)
      setBudgets(nextBudgets)
      setObligations(nextObligations)
      setCapitalGoals(nextCapitalGoals)
      setRecurringItems(nextRecurringItems)
      setAllocationRule(nextAllocationRules.find(item => item.currency === 'TRY') ?? null)
    } catch {
      onError('Yerel veriler okunamadı. Tarayıcı depolama iznini kontrol et.')
    } finally {
      setLoading(false)
    }
  }, [reloadCategories, onError])

  return {
    accounts,
    exchangeRates,
    transactions,
    debts,
    assetHoldings,
    assetValuations,
    budgets,
    obligations,
    allocationRule,
    setAllocationRule,
    capitalGoals,
    recurringItems,
    loading,
    reload
  }
}
