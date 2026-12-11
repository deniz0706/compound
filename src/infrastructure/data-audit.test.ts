import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { auditLocalData } from './data-audit'
import { closeDatabaseForTests, getDatabase } from './database/db'
import type { FinancialAccount } from '../domain/account'
import type { FinancialTransaction } from '../domain/transaction'
import { createSystemCategories } from '../domain/category'
import { createInstallmentPlan } from '../domain/installment-plan'

const systemCategories = createSystemCategories()
const marketCategoryId = systemCategories.find(item => item.name === 'Market' && item.kind === 'expense')!.id
const housingCategoryId = systemCategories.find(item => item.name === 'Konut' && item.kind === 'expense')!.id

const metadata = {
  created_at: '2026-12-10T08:00:00.000Z',
  updated_at: '2026-12-10T08:00:00.000Z',
  deleted_at: null,
  owner_id: null
}
const account: FinancialAccount = {
  ...metadata, id: 'audit-account', name: 'Günlük', type: 'bank',
  openingBalance: { minorUnits: 100000, currency: 'TRY' }, institution: null
}
const transaction: FinancialTransaction = {
  ...metadata, id: 'audit-transaction', kind: 'expense',
  amount: { minorUnits: 2500, currency: 'TRY' }, title: 'Market',
  categoryId: marketCategoryId, accountId: account.id, destinationAccountId: null,
  occurredAt: '2026-12-10T08:00:00.000Z', note: null
}

afterAll(async () => closeDatabaseForTests())

describe('auditLocalData', () => {
  beforeEach(async () => {
    await closeDatabaseForTests()
    const db = await getDatabase()
    const names = ['accounts','transactions','budgets','categories','obligations','debts','allocationRules','capitalGoals','recurringTransactions','exchangeRates','assetHoldings','assetValuations','cardStatements'] as const
    const tx = db.transaction(names as never, 'readwrite')
    for (const name of names) await tx.objectStore(name as never).clear()
    await tx.done
    for (const category of systemCategories) await db.put('categories', category)
  })

  it('reports a clean database without changing records', async () => {
    const db = await getDatabase()
    await db.put('accounts', account)
    await db.put('transactions', transaction)
    const report = await auditLocalData(new Date('2026-12-10T09:00:00.000Z'))
    expect(report.recordsChecked).toBe(15)
    expect(report.errors).toBe(0)
    expect(report.warnings).toBe(0)
    expect(await db.get('transactions', transaction.id)).toEqual(transaction)
  })

  it('detects active transactions linked to a missing account', async () => {
    const db = await getDatabase()
    await db.put('transactions', { ...transaction, accountId: 'missing-account' })
    const report = await auditLocalData()
    expect(report.issues).toContainEqual(expect.objectContaining({
      severity: 'error', code: 'missing-account', store: 'transactions', recordId: transaction.id
    }))
  })

  it('detects currency mismatches and references to archived accounts', async () => {
    const db = await getDatabase()
    await db.put('accounts', { ...account, deleted_at: '2026-12-10T08:30:00.000Z' })
    await db.put('transactions', { ...transaction, amount: { minorUnits: 2500, currency: 'USD' } })
    const report = await auditLocalData()
    expect(report.issues.some(issue => issue.code === 'archived-account-reference')).toBe(true)
    expect(report.issues.some(issue => issue.code === 'account-currency-mismatch')).toBe(true)
  })

  it('detects duplicate active monthly budgets for the same category', async () => {
    const db = await getDatabase()
    const budget = {
      ...metadata, id: 'budget-one', categoryId: marketCategoryId,
      amount: { minorUnits: 50000, currency: 'TRY' }, period: 'monthly' as const,
      startsOn: '2026-12-01'
    }
    await db.put('budgets', budget)
    await db.put('budgets', { ...budget, id: 'budget-two', amount: { minorUnits: 75000, currency: 'TRY' }, startsOn: '2026-12-15' })
    const report = await auditLocalData()
    expect(report.issues.some(issue => issue.code === 'duplicate-monthly-budget' && issue.store === 'budgets')).toBe(true)
  })


  it('audits card statement account links and repayment ledger references', async () => {
    const db = await getDatabase()
    const card: FinancialAccount = {
      ...account, id: 'audit-card', name: 'Kart', type: 'credit',
      statementClosingDay: 15, paymentDueDay: 25, minimumPaymentPercent: 20
    }
    await db.put('accounts', card)
    const repayment: FinancialTransaction = {
      ...transaction, id: 'audit-card-repayment', kind: 'transfer', title: 'Kart ödemesi',
      categoryId: null, accountId: account.id, destinationAccountId: card.id,
      amount: { minorUnits: 5000, currency: 'TRY' }, occurredAt: '2026-12-20T08:00:00.000Z'
    }
    await db.put('transactions', repayment)
    await db.put('cardStatements', {
      ...metadata, id: 'audit-card-statement', accountId: card.id, currency: 'TRY',
      closingDate: '2026-12-15', paymentDueDate: '2027-01-05',
      statementBalanceMinorUnits: 10000, actualMinimumPaymentMinorUnits: 2000,
      payments: [{ transactionId: repayment.id, amountMinorUnits: 2000, paidAt: repayment.occurredAt }]
    })
    await db.put('cardStatements', {
      ...metadata, id: 'audit-card-statement-next', accountId: card.id, currency: 'TRY',
      closingDate: '2026-12-16', paymentDueDate: '2027-01-05',
      statementBalanceMinorUnits: 10000, actualMinimumPaymentMinorUnits: 2000,
      payments: [{ transactionId: repayment.id, amountMinorUnits: 3000, paidAt: repayment.occurredAt }]
    })
    const report = await auditLocalData()
    expect(report.issues.some(issue => issue.store === 'cardStatements' && issue.code === 'invalid-card-statement-payment')).toBe(false)
    expect(report.issues.some(issue => issue.store === 'cardStatements' && issue.code === 'invalid-card-statement-account')).toBe(false)
  })

  it('audits installment repayment links and transfer over-allocation', async () => {
    const db = await getDatabase()
    const card: FinancialAccount = {
      ...account, id: 'installment-audit-card', name: 'Taksit kartı', type: 'credit',
      openingBalance: { minorUnits: 0, currency: 'TRY' }
    }
    await db.put('accounts', account)
    await db.put('accounts', card)
    const repayment: FinancialTransaction = {
      ...transaction, id: 'installment-audit-payment', kind: 'transfer', title: 'Kart ödemesi',
      categoryId: null, accountId: account.id, destinationAccountId: card.id,
      amount: { minorUnits: 5000, currency: 'TRY' }, occurredAt: '2026-12-20T08:00:00.000Z'
    }
    const plan = createInstallmentPlan(9000, 3, '2026-11-01')
    plan.installments[0].payments = [{ transactionId: repayment.id, amountMinorUnits: 1000, paidAt: repayment.occurredAt }]
    await db.put('transactions', repayment)
    await db.put('transactions', {
      ...transaction, id: 'installment-audit-purchase', accountId: card.id,
      title: 'Taksitli alışveriş', categoryId: null,
      amount: { minorUnits: 9000, currency: 'TRY' }, installmentPlan: plan
    })
    let report = await auditLocalData()
    expect(report.issues.some(issue => issue.code === 'invalid-installment-payment')).toBe(false)
    await db.put('transactions', { ...repayment, destinationAccountId: account.id })
    report = await auditLocalData()
    expect(report.issues.some(issue => issue.code === 'invalid-installment-payment' && issue.recordId === 'installment-audit-purchase')).toBe(true)
  })

  it('does not flag retained valuation history for an archived holding as orphaned', async () => {
    const db = await getDatabase()
    const holding = { ...metadata, id: 'archived-gold', name: 'Gram altın', kind: 'gold' as const, instrumentCode: 'gold:gram:24k', unit: 'gram', purity: '24 ayar', note: null, deleted_at: '2026-12-11T00:00:00.000Z' }
    const valuation = { ...metadata, id: 'archived-gold-price', holdingId: holding.id, quantityScaled: 1_000_000, unitPrice: { minorUnits: 600000, currency: 'TRY' }, effectiveAt: '2026-12-10T00:00:00.000Z', sourceLabel: 'Manual' }
    await db.put('assetHoldings', holding)
    await db.put('assetValuations', valuation)
    const report = await auditLocalData()
    expect(report.issues.some(issue => issue.code === 'orphan-asset-valuation')).toBe(false)
  })

  it('reports a trade whose principal row is missing its declared fee partner', async () => {
    const db = await getDatabase()
    const usdAccount: FinancialAccount = { ...account, id: 'audit-trade-account', openingBalance: { minorUnits: 500000, currency: 'USD' } }
    await db.put('accounts', usdAccount)
    const holding = {
      ...metadata, id: 'audit-trade-holding', name: 'Bitcoin', kind: 'crypto' as const,
      instrumentCode: 'bitcoin', unit: 'BTC', purity: null, note: null
    }
    await db.put('assetHoldings', holding)
    await db.put('transactions', {
      ...transaction, id: 'audit-trade-principal', accountId: usdAccount.id,
      amount: { minorUnits: 300000, currency: 'USD' }, categoryId: null,
      title: 'Varlık alımı',
      assetTradeAllocation: {
        tradeId: 'audit-trade-1', holdingId: holding.id, side: 'buy' as const,
        role: 'principal' as const, quantityScaled: 2_000_000,
        grossMinorUnits: 300000, feeMinorUnits: 500
      }
    })
    const report = await auditLocalData()
    expect(report.issues.some(issue => issue.code === 'invalid-asset-trade-ledger')).toBe(true)
  })

  it('warns about a possible duplicate unlinked 24k holding beside a bank gold balance', async () => {
    const db = await getDatabase()
    const goldAccount: FinancialAccount = {
      ...account, id: 'audit-bank-gold', name: 'Banka gram altın',
      openingBalance: { minorUnits: 1250000, currency: 'XAU' }
    }
    await db.put('accounts', goldAccount)
    await db.put('assetHoldings', {
      ...metadata, id: 'manual-bank-gold-copy', name: 'Gram altın',
      kind: 'gold', instrumentCode: 'gold:gram:24k', unit: 'gram',
      purity: '24 ayar', note: null
    })
    const report = await auditLocalData()
    expect(report.issues).toContainEqual(expect.objectContaining({
      severity: 'warning', code: 'possible-duplicate-bank-gold-holding',
      store: 'assetHoldings', recordId: 'manual-bank-gold-copy'
    }))
  })

  it('flags XAU balance accounts linked as portfolio custody accounts', async () => {
    const db = await getDatabase()
    const goldAccount: FinancialAccount = { ...account, id: 'audit-xau', name: 'Banka altın', openingBalance: { minorUnits: 2500, currency: 'XAU' } }
    await db.put('accounts', goldAccount)
    await db.put('assetHoldings', {
      ...metadata, id: 'duplicate-gold', name: 'Gram altın', kind: 'gold',
      instrumentCode: 'gold:gram:24k', unit: 'gram', purity: '24 ayar',
      note: null, accountId: goldAccount.id
    })
    const report = await auditLocalData()
    expect(report.issues.some(issue => issue.code === 'duplicate-xau-custody' && issue.recordId === 'duplicate-gold')).toBe(true)
  })

  it('detects duplicate recurring occurrences and duplicate exchange snapshots', async () => {
    const db = await getDatabase()
    const recurringBase = {
      ...metadata, id: 'recurring-a', title: 'Kira', kind: 'expense' as const,
      amount: { minorUnits: 10000, currency: 'TRY' }, accountId: account.id,
      categoryId: housingCategoryId, frequency: 'monthly' as const, interval: 1,
      nextDueOn: '2026-12-10', anchorDay: 10, anchorMonth: 12,
      endDate: null, status: 'active' as const, note: null
    }
    await db.put('accounts', account)
    await db.put('recurringTransactions', recurringBase)
    await db.put('transactions', { ...transaction, id: 'occurrence-1', recurringTemplateId: recurringBase.id, recurringOccurrenceDate: '2026-12-10' })
    await db.put('transactions', { ...transaction, id: 'occurrence-2', recurringTemplateId: recurringBase.id, recurringOccurrenceDate: '2026-12-10' })
    const rate = {
      ...metadata, id: 'rate-1', baseCurrency: 'USD', quoteCurrency: 'TRY',
      rateScaled: 3_500_000_000, effectiveAt: '2026-12-10T00:00:00.000Z',
      source: 'provider' as const, sourceLabel: 'Test'
    }
    await db.put('exchangeRates', rate)
    await db.put('exchangeRates', { ...rate, id: 'rate-2' })
    const report = await auditLocalData()
    expect(report.issues.some(issue => issue.code === 'duplicate-recurring-occurrence')).toBe(true)
    expect(report.issues.some(issue => issue.code === 'duplicate-exchange-rate')).toBe(true)
  })
})
