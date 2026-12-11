import { getDatabase } from './database/db'
import { calculateAccountBalance, validateAccount, type FinancialAccount } from '../domain/account'
import { validateTransaction, type FinancialTransaction } from '../domain/transaction'
import { validateBudget, type CategoryBudget } from '../domain/budget'
import { validateCategory, type FinancialCategory } from '../domain/category'
import { validateObligation, type FinancialObligation } from '../domain/obligation'
import { validateDebt, validateDebtOriginationTransaction, validateDebtRepaymentTransaction, type FinancialDebt } from '../domain/debt'
import { validateAllocationRule, type AllocationRule } from '../domain/allocation'
import { validateCapitalGoal, type CapitalGoal } from '../domain/capital-goal'
import { validateRecurringTransaction, type RecurringTransaction } from '../domain/recurring-transaction'
import { validateExchangeRate, type ExchangeRate } from '../domain/exchange-rate'
import { validateAssetHolding, validateAssetValuation, type AssetHolding, type AssetValuation } from '../domain/asset'
import { BACKUP_STORES, type BackupStoreName } from './backup'
import { validateCardStatementRecord, type CardStatementRecord } from '../domain/card-statement-record'
import { localDateString } from '../domain/date'
import { validateAssetTradeLedger } from '../domain/asset-trade'

export interface DataAuditIssue {
  severity: 'error' | 'warning'
  code: string
  store: BackupStoreName
  recordId: string | null
  message: string
}

export interface DataAuditReport {
  checkedAt: string
  recordsChecked: number
  errors: number
  warnings: number
  issues: DataAuditIssue[]
}

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase('tr-TR')
}

/** Read-only consistency audit. It never repairs, deletes, or rewrites user data. */
export async function auditLocalData(now = new Date()): Promise<DataAuditReport> {
  const database = await getDatabase()
  const transaction = database.transaction(BACKUP_STORES as never, 'readonly')
  const entries = await Promise.all(BACKUP_STORES.map(async store => [
    store,
    await transaction.objectStore(store as never).getAll() as unknown[]
  ] as const))
  await transaction.done

  const data = Object.fromEntries(entries) as Record<BackupStoreName, unknown[]>
  const issues: DataAuditIssue[] = []
  const add = (severity: DataAuditIssue['severity'], code: string, store: BackupStoreName, recordId: string | null, message: string) => {
    issues.push({ severity, code, store, recordId, message })
  }
  const rows = <T>(store: BackupStoreName) => data[store] as T[]
  const active = <T extends { deleted_at: string | null }>(store: BackupStoreName) => rows<T>(store).filter(row => row.deleted_at === null)

  const accounts = rows<FinancialAccount>('accounts')
  const transactions = rows<FinancialTransaction>('transactions')
  const budgets = rows<CategoryBudget>('budgets')
  const categories = rows<FinancialCategory>('categories')
  const obligations = rows<FinancialObligation>('obligations')
  const debts = rows<FinancialDebt>('debts')
  const rules = rows<AllocationRule>('allocationRules')
  const goals = rows<CapitalGoal>('capitalGoals')
  const recurring = rows<RecurringTransaction>('recurringTransactions')
  const rates = rows<ExchangeRate>('exchangeRates')
  const assetHoldings = rows<AssetHolding>('assetHoldings')
  const assetValuations = rows<AssetValuation>('assetValuations')
  const statements = rows<CardStatementRecord>('cardStatements')

  const accountById = new Map(accounts.map(item => [item.id, item]))
  const categoryById = new Map<string, FinancialCategory>()
  const categoryNames = new Set<string>()
  for (const category of categories.filter(item => item.deleted_at === null && item.archivedAt === null)) {
    const key = category.kind + ':' + normalize(category.name)
    if (categoryNames.has(key)) add('error', 'duplicate-category', 'categories', category.id, 'Aynı türde aynı isimle birden fazla etkin kategori var.')
    else categoryNames.add(key)
  }
  for (const category of categories.filter(item => item.deleted_at === null)) categoryById.set(category.id, category)
  const categoryExists = (id: string | null, kind: 'income' | 'expense') => {
    if (id === null) return true
    return categoryById.get(id)?.kind === kind
  }
  const checkAccount = (accountId: string, currency: string, store: BackupStoreName, id: string, purpose: string, allowCredit = true) => {
    const account = accountById.get(accountId)
    if (!account) add('error', 'missing-account', store, id, purpose + ': bağlı hesap bulunamadı.')
    else {
      if (account.deleted_at !== null) add('error', 'archived-account-reference', store, id, purpose + ': arşivlenmiş hesaba bağlı.')
      if (account.openingBalance.currency !== currency) add('error', 'account-currency-mismatch', store, id, purpose + ': hesap para birimi tutarla uyuşmuyor.')
      if (!allowCredit && account.type === 'credit') add('error', 'credit-account-not-allowed', store, id, purpose + ': kredi kartı hesabı burada kullanılamaz.')
    }
  }
  const validate = (store: BackupStoreName, records: Array<{id:string}>, fn: (row: never) => void) => {
    for (const record of records) {
      try { fn(record as never) }
      catch (cause) { add('error', 'invalid-record', store, record.id, cause instanceof Error ? cause.message : 'Kayıt doğrulanamadı.') }
    }
  }

  validate('accounts', accounts, validateAccount)
  validate('transactions', transactions, validateTransaction)
  try {
    validateAssetTradeLedger(transactions)
  } catch (cause) {
    add('error', 'invalid-asset-trade-ledger', 'transactions', null,
      cause instanceof Error ? cause.message : 'Varlık işlem anapara/masraf eşleşmesi doğrulanamadı.')
  }

  validate('budgets', budgets, validateBudget)
  for (const category of categories) { try { validateCategory(category, categories) } catch (cause) { add('error', 'invalid-record', 'categories', category.id, cause instanceof Error ? cause.message : 'Kategori doğrulanamadı.') } }
  validate('obligations', obligations, validateObligation)
  validate('debts', debts, validateDebt)
  validate('allocationRules', rules, validateAllocationRule)
  validate('capitalGoals', goals, validateCapitalGoal)
  validate('recurringTransactions', recurring, validateRecurringTransaction)
  validate('exchangeRates', rates, validateExchangeRate)
  validate('assetHoldings', assetHoldings, validateAssetHolding)
  const knownHoldingIds = new Set(assetHoldings.map(item => item.id))
  for (const trade of active<FinancialTransaction>('transactions').filter(item => item.assetTradeAllocation)) {
    if (!knownHoldingIds.has(trade.assetTradeAllocation!.holdingId)) {
      add('error', 'missing-asset-trade-holding', 'transactions', trade.id, 'Varlık işlem hareketinin bağlı olduğu portföy kaydı bulunamadı.')
    }
  }

  const bankGoldAccounts = active<FinancialAccount>('accounts').filter(account =>
    account.openingBalance.currency === 'XAU' && calculateAccountBalance(account, transactions).minorUnits > 0
  )
  if (bankGoldAccounts.length > 0) {
    for (const holding of active<AssetHolding>('assetHoldings').filter(item =>
      item.kind === 'gold' && item.instrumentCode.trim().toLowerCase() === 'gold:gram:24k' && !item.accountId
    )) {
      add('warning', 'possible-duplicate-bank-gold-holding', 'assetHoldings', holding.id,
        'Ayrı kaydedilmiş 24 ayar gram altın varlığı ile banka XAU hesabı birlikte bulunuyor. Aynı gramlar iki kez girilmiş olabilir; miktarları kontrol et. Kayıt otomatik silinmedi.')
    }
  }

  for (const holding of active<AssetHolding>('assetHoldings')) {
    if (!holding.accountId) continue
    const custody = accountById.get(holding.accountId)
    if (!custody || custody.deleted_at !== null || custody.archivedAt != null) {
      add('error', 'invalid-asset-custody-account', 'assetHoldings', holding.id, 'Varlığın bağlı olduğu saklama hesabı bulunamadı veya etkin değil.')
    } else {
      if (custody.type === 'credit') add('error', 'credit-asset-custody-account', 'assetHoldings', holding.id, 'Kredi kartı hesabı varlık saklama hesabı olamaz.')
      if (custody.openingBalance.currency === 'XAU') add('error', 'duplicate-xau-custody', 'assetHoldings', holding.id, 'XAU gram altın hesabına bağlı portföy kaydı aynı altını iki kez sayabilir; saklama bağlantısını kaldır.')
    }
  }
  validate('assetValuations', assetValuations, validateAssetValuation)
  validate('cardStatements', statements, validateCardStatementRecord)

  for (const item of active<FinancialTransaction>('transactions')) {
    checkAccount(item.accountId, item.amount.currency, 'transactions', item.id, 'İşlem hesabı')
    if (item.kind === 'transfer' && item.destinationAccountId) checkAccount(item.destinationAccountId, item.amount.currency, 'transactions', item.id, 'Transfer hedefi')
    if (item.kind !== 'transfer' && !categoryExists(item.categoryId, item.kind)) add('error', 'missing-category', 'transactions', item.id, 'İşlem kategorisi bulunamadı veya türü uyuşmuyor.')
    if (item.recurringTemplateId) {
      const template = recurring.find(entry => entry.id === item.recurringTemplateId)
      if (!template) add('warning', 'missing-recurring-template', 'transactions', item.id, 'İşlemin bağlı olduğu tekrarlayan şablon bulunamadı.')
      else if (template.kind !== item.kind || template.accountId !== item.accountId || template.amount.currency !== item.amount.currency) {
        add('error', 'recurring-template-mismatch', 'transactions', item.id, 'Tekrarlayan işlem, şablonuyla tür/hesap/para birimi bakımından uyuşmuyor.')
      }
    }
  }

  const debtAllocations = new Map<string, number>()
  const debtOrigins = new Set<string>()
  for (const item of active<FinancialDebt>('debts')) {
    if (debtOrigins.has(item.originTransactionId)) add('error', 'duplicate-debt-origin-link', 'debts', item.id, 'Bir başlangıç hareketi birden fazla borç kaydına bağlanmış.')
    debtOrigins.add(item.originTransactionId)
    const origin = transactions.find(transaction => transaction.id === item.originTransactionId)
    try { if (!origin) throw new TypeError('missing'); validateDebtOriginationTransaction(item, origin) }
    catch { add('error', 'invalid-debt-origination-link', 'debts', item.id, 'Borç başlangıç hareketi anapara, yön ve para birimiyle eşleşmiyor.') }
    for (const repayment of item.repayments) {
      const ledger = transactions.find(transaction => transaction.id === repayment.transactionId)
      try {
        if (!ledger) throw new TypeError('missing')
        validateDebtRepaymentTransaction(item, repayment, ledger)
        const allocated = (debtAllocations.get(repayment.transactionId) ?? 0) + repayment.amount.minorUnits
        if (!Number.isSafeInteger(allocated) || allocated > ledger.amount.minorUnits) {
          add('error', 'debt-repayment-overallocated', 'debts', item.id, 'Bir defter işlemine bağlanan borç ödemeleri işlem tutarını aşıyor.')
        } else debtAllocations.set(repayment.transactionId, allocated)
      } catch {
        add('error', 'invalid-debt-repayment-link', 'debts', item.id, 'Borç geri ödemesi doğru yönde, etkin ve yeterli tutarda bir defter işlemine bağlı değil.')
      }
    }
  }

  for (const item of active<FinancialObligation>('obligations')) {
    if (item.accountId) checkAccount(item.accountId, item.amount.currency, 'obligations', item.id, 'Ödeme yükümlülüğü')
  }
  const budgetKeys = new Set<string>()
  for (const item of active<CategoryBudget>('budgets')) {
    if (!categoryExists(item.categoryId, 'expense')) add('error', 'missing-budget-category', 'budgets', item.id, 'Bütçe kategorisi etkin bir gider kategorisi değil.')
    const key = item.categoryId + ':' + item.period + ':' + item.startsOn.slice(0, 7)
    if (budgetKeys.has(key)) add('error', 'duplicate-monthly-budget', 'budgets', item.id, 'Aynı kategori ve ay için birden fazla etkin bütçe kaydı var.')
    budgetKeys.add(key)
  }
  for (const item of active<RecurringTransaction>('recurringTransactions')) {
    checkAccount(item.accountId, item.amount.currency, 'recurringTransactions', item.id, 'Tekrarlayan işlem', item.kind === 'expense')
    if (item.kind !== 'transfer' && !categoryExists(item.categoryId, item.kind)) add('error', 'missing-category', 'recurringTransactions', item.id, 'Tekrarlayan işlem kategorisi bulunamadı veya türü uyuşmuyor.')
    if (item.kind === 'transfer' && item.destinationAccountId) checkAccount(item.destinationAccountId, item.amount.currency, 'recurringTransactions', item.id, 'Tekrarlayan transfer hedefi', false)
  }

  const usedGoalAccounts = new Set<string>()
  for (const item of active<CapitalGoal>('capitalGoals')) {
    checkAccount(item.accountId, item.target.currency, 'capitalGoals', item.id, 'Sermaye hedefi', false)
    if (usedGoalAccounts.has(item.accountId)) add('error', 'duplicate-goal-account', 'capitalGoals', item.id, 'Aynı hesap birden fazla etkin sermaye hedefine bağlı.')
    usedGoalAccounts.add(item.accountId)
  }

  const occurrenceKeys = new Set<string>()
  for (const item of active<FinancialTransaction>('transactions')) {
    if (!item.recurringTemplateId || !item.recurringOccurrenceDate) continue
    const key = item.recurringTemplateId + ':' + item.recurringOccurrenceDate
    if (occurrenceKeys.has(key)) add('error', 'duplicate-recurring-occurrence', 'transactions', item.id, 'Aynı tekrarlayan ödeme dönemi birden fazla kez kaydedilmiş.')
    occurrenceKeys.add(key)
  }

  const statementKeys = new Set<string>()
  const reconciledPayments = new Map<string, number>()
  for (const statement of active<CardStatementRecord>('cardStatements')) {
    const account = accountById.get(statement.accountId)
    if (!account || account.type !== 'credit' || account.openingBalance.currency !== statement.currency) add('error', 'invalid-card-statement-account', 'cardStatements', statement.id, 'Ekstre kart hesabı bulunamadı veya para birimi uyuşmuyor.')
    const key = statement.accountId + ':' + statement.closingDate
    if (statementKeys.has(key)) add('error', 'duplicate-card-statement', 'cardStatements', statement.id, 'Aynı kart ve kesim tarihi için birden fazla ekstre kaydı var.')
    statementKeys.add(key)
    for (const payment of statement.payments) {
      const ledger = transactions.find(item => item.id === payment.transactionId && item.deleted_at === null)
      if (!ledger || ledger.kind !== 'transfer' || ledger.destinationAccountId !== statement.accountId || ledger.amount.currency !== statement.currency || payment.amountMinorUnits > ledger.amount.minorUnits || ledger.occurredAt !== payment.paidAt) add('error', 'invalid-card-statement-payment', 'cardStatements', statement.id, 'Ekstre ödemesi karşılık gelen kart geri ödeme transferiyle uyuşmuyor.')
      reconciledPayments.set(payment.transactionId, (reconciledPayments.get(payment.transactionId) ?? 0) + payment.amountMinorUnits)
    }
  }

  for (const [transactionId, allocated] of reconciledPayments) {
    const ledger = transactions.find(item => item.id === transactionId && item.deleted_at === null)
    if (ledger && allocated > ledger.amount.minorUnits) add('error', 'overallocated-card-payment', 'cardStatements', transactionId, 'Ekstrelerle mutabık kılınan toplam geri ödeme, defter transferi tutarını aşıyor.')
  }

  const installmentPaymentAmounts = new Map<string, number>()
  for (const purchase of active<FinancialTransaction>('transactions')) {
    if (!purchase.installmentPlan) continue
    const card = accountById.get(purchase.accountId)
    if (!card || card.type !== 'credit' || card.archivedAt != null) {
      add('error', 'invalid-installment-card', 'transactions', purchase.id, 'Taksit planı etkin bir kredi kartı hesabına bağlı değil.')
      continue
    }
    for (const part of purchase.installmentPlan.installments) {
      for (const allocation of part.payments ?? []) {
        const ledger = transactions.find(item => item.id === allocation.transactionId && item.deleted_at === null)
        const source = ledger ? accountById.get(ledger.accountId) : undefined
        let paymentDate = ''
        try { if (ledger) paymentDate = localDateString(new Date(ledger.occurredAt)) } catch { /* Invalid dates are reported below. */ }
        if (!ledger || ledger.kind !== 'transfer' || ledger.destinationAccountId !== card.id ||
            ledger.amount.currency !== purchase.amount.currency || ledger.occurredAt !== allocation.paidAt ||
            !source || source.deleted_at !== null || source.archivedAt != null || source.type === 'credit' ||
            source.openingBalance.currency !== purchase.amount.currency || !paymentDate || paymentDate < part.dueOn) {
          add('error', 'invalid-installment-payment', 'transactions', purchase.id, 'Taksit eşleştirmesi aynı karta yapılmış geçerli bir geri ödeme transferine bağlı değil.')
          continue
        }
        const total = (installmentPaymentAmounts.get(allocation.transactionId) ?? 0) + allocation.amountMinorUnits
        if (!Number.isSafeInteger(total) || total > ledger.amount.minorUnits) {
          add('error', 'overallocated-installment-payment', 'transactions', purchase.id, 'Bir geri ödeme transferine ayrılan taksit eşleştirmeleri transfer tutarını aşıyor.')
        }
        installmentPaymentAmounts.set(allocation.transactionId, total)
      }
    }
  }

  const holdingIds = new Set(rows<AssetHolding>('assetHoldings').map(item => item.id))
  for (const valuation of active<AssetValuation>('assetValuations')) {
    if (!holdingIds.has(valuation.holdingId)) add('error', 'orphan-asset-valuation', 'assetValuations', valuation.id, 'Varlık fiyat kaydı etkin bir varlığa bağlı değil.')
  }

  const rateKeys = new Set<string>()
  for (const item of active<ExchangeRate>('exchangeRates')) {
    const key = item.baseCurrency + ':' + item.quoteCurrency + ':' + item.effectiveAt
    if (rateKeys.has(key)) add('warning', 'duplicate-exchange-rate', 'exchangeRates', item.id, 'Aynı döviz çifti ve tarih için birden fazla etkin kur kaydı var.')
    rateKeys.add(key)
  }

  for (const item of active<FinancialTransaction>('transactions')) {
    if (item.kind === 'transfer' && item.destinationAccountId === item.accountId) add('error', 'self-transfer', 'transactions', item.id, 'Transfer kaynak ve hedef hesabı aynı.')
  }

  const errors = issues.filter(item => item.severity === 'error').length
  const warnings = issues.filter(item => item.severity === 'warning').length
  return { checkedAt: now.toISOString(), recordsChecked: BACKUP_STORES.reduce((sum, store) => sum + data[store].length, 0), errors, warnings, issues }
}
