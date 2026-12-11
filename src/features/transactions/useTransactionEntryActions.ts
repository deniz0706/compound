import type { Dispatch, FormEvent, SetStateAction } from 'react'
import type { FinancialAccount } from '../../domain/account'
import type { FinancialCategory } from '../../domain/category'
import type { CategoryRule } from '../../domain/categorization'
import { normalizeTitle } from '../../domain/categorization'
import { createInstallmentPlan } from '../../domain/installment-plan'
import { getCurrencyFractionDigits, parseMoneyInput } from '../../domain/money'
import { localDateNoonIso, localDateString } from '../../domain/date'
import { newRecordMetadata } from '../../domain/record'
import type { FinancialTransaction, TransactionKind } from '../../domain/transaction'
import { getQuickExpenseTitle } from './quick-expense'

interface Params {
  accounts: FinancialAccount[]
  transactions: FinancialTransaction[]
  categories: FinancialCategory[]
  categoryRules: CategoryRule[]
  ruleSuggestion: Pick<CategoryRule, 'categoryId'> | null
  entryKind: TransactionKind
  entryAmount: string
  entryTitle: string
  entryAccount: string
  entryDestination: string
  entryCategory: string
  entryTags: string
  entrySplitEnabled: boolean
  entrySplitCategory: string
  entrySplitAmount: string
  entryDate: string
  installmentEnabled: boolean
  installmentCount: string
  installmentFirstDueOn: string
  editingTransactionId: string | null
  quickAddMode: boolean
  savingTransaction: boolean
  setSavingTransaction: Dispatch<SetStateAction<boolean>>
  setError: (message: string) => void
  setEntryKind: Dispatch<SetStateAction<TransactionKind>>
  setEntryAmount: Dispatch<SetStateAction<string>>
  setEntryTitle: Dispatch<SetStateAction<string>>
  setEntryAccount: Dispatch<SetStateAction<string>>
  setEntryDestination: Dispatch<SetStateAction<string>>
  setEntryCategory: Dispatch<SetStateAction<string>>
  setEntryTags: Dispatch<SetStateAction<string>>
  setEntrySplitEnabled: Dispatch<SetStateAction<boolean>>
  setEntrySplitCategory: Dispatch<SetStateAction<string>>
  setEntrySplitAmount: Dispatch<SetStateAction<string>>
  setEntryDate: Dispatch<SetStateAction<string>>
  setInstallmentEnabled: Dispatch<SetStateAction<boolean>>
  setInstallmentCount: Dispatch<SetStateAction<string>>
  setInstallmentFirstDueOn: Dispatch<SetStateAction<string>>
  setEditingTransactionId: Dispatch<SetStateAction<string | null>>
  setQuickAddMode: Dispatch<SetStateAction<boolean>>
  setShowTransactionForm: Dispatch<SetStateAction<boolean>>
  setShowAccountForm: Dispatch<SetStateAction<boolean>>
  setTab: (tab: 'transactions') => void
  persistTransaction: (item: FinancialTransaction) => Promise<void>
  persistCategoryRule: (rule: CategoryRule) => Promise<void>
  onIncomeCreated: (transaction: FinancialTransaction, accountId: string) => void
  reload: () => Promise<void>
}

export function useTransactionEntryActions(params: Params) {
  const saveTransaction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (params.savingTransaction) return
    params.setSavingTransaction(true)
    params.setError('')
    try {
      const selected = params.accounts.find(account => account.id === params.entryAccount)
      if (!selected) throw new Error('Önce bir hesap seçmelisin.')
      const parsed = parseMoneyInput(params.entryAmount, selected.openingBalance.currency)
      if (parsed.minorUnits <= 0) throw new Error('Tutar sıfırdan büyük olmalı.')
      const destination = params.entryKind === 'transfer' ? params.accounts.find(account => account.id === params.entryDestination) : null
      if (params.entryKind === 'transfer' && (!destination || destination.id === selected.id)) throw new Error('Farklı bir hedef hesap seçmelisin.')
      if (destination && destination.openingBalance.currency !== selected.openingBalance.currency) throw new Error('Şimdilik transferlerde iki hesap da aynı para biriminde olmalı.')
      const existing = params.editingTransactionId ? params.transactions.find(item => item.id === params.editingTransactionId) : undefined
      const tags = [...new Set(params.entryTags.split(',').map(tag => tag.trim()).filter(Boolean))].slice(0, 20)
      let splits: FinancialTransaction['splits']
      if (params.entrySplitEnabled && params.entryKind !== 'transfer') {
        if (!params.entrySplitCategory) throw new Error('İkinci kategori seçmelisin.')
        const splitAmount = parseMoneyInput(params.entrySplitAmount, selected.openingBalance.currency).minorUnits
        if (splitAmount <= 0 || splitAmount >= parsed.minorUnits) throw new Error('İkinci kategori tutarı toplam işlem tutarından küçük ve sıfırdan büyük olmalı.')
        splits = [
          { categoryId: params.entryCategory || null, amountMinorUnits: parsed.minorUnits - splitAmount },
          { categoryId: params.entrySplitCategory, amountMinorUnits: splitAmount }
        ]
      }
      const metadata = existing ? { ...existing, updated_at: new Date().toISOString() } : newRecordMetadata()
      const transaction: FinancialTransaction = {
        ...metadata,
        kind: params.entryKind,
        amount: parsed,
        title: params.entryTitle.trim() || (params.quickAddMode ? getQuickExpenseTitle(params.entryCategory, params.categories) : ''),
        categoryId: params.entryKind === 'transfer' ? null : params.entryCategory || null,
        accountId: selected.id,
        destinationAccountId: destination?.id ?? null,
        occurredAt: localDateNoonIso(params.entryDate),
        note: null,
        tags,
        ...(splits ? { splits } : existing?.splits ? { splits: undefined } : {}),
        ...(existing?.installmentPlan ? { installmentPlan: existing.installmentPlan } :
          params.entryKind === 'expense' && selected.type === 'credit' && params.installmentEnabled
            ? { installmentPlan: createInstallmentPlan(parsed.minorUnits, Number(params.installmentCount), params.installmentFirstDueOn) }
            : {})
      }
      await params.persistTransaction(transaction)
      if (params.ruleSuggestion) {
        const appliedRule = params.categoryRules.find(rule =>
          rule.categoryId === params.ruleSuggestion!.categoryId &&
          rule.kind === transaction.kind && rule.enabled &&
          normalizeTitle(transaction.title).includes(normalizeTitle(rule.pattern))
        )
        if (appliedRule) await params.persistCategoryRule({ ...appliedRule, hitCount: appliedRule.hitCount + 1 })
      }
      if (!existing && transaction.kind === 'income' && transaction.amount.currency === 'TRY' && selected.type !== 'credit') {
        params.onIncomeCreated(transaction, selected.id)
      }
      params.setEntryTitle('')
      params.setEntryAmount('')
      params.setEntryDestination('')
      params.setEntryCategory('')
      params.setEntryTags('')
      params.setEntrySplitEnabled(false)
      params.setEntrySplitCategory('')
      params.setEntrySplitAmount('')
      params.setInstallmentEnabled(false)
      params.setEditingTransactionId(null)
      params.setShowTransactionForm(false)
      await params.reload()
    } catch (cause) {
      params.setError(cause instanceof Error ? cause.message : 'İşlem kaydedilemedi.')
    } finally {
      params.setSavingTransaction(false)
    }
  }

  const editTransaction = (transaction: FinancialTransaction) => {
    params.setEditingTransactionId(transaction.id)
    params.setQuickAddMode(false)
    params.setEntryKind(transaction.kind)
    params.setEntryTitle(transaction.title)
    params.setEntryAmount(String(transaction.amount.minorUnits / (10 ** getCurrencyFractionDigits(transaction.amount.currency))).replace('.', ','))
    params.setEntryAccount(transaction.accountId)
    params.setEntryDestination(transaction.destinationAccountId ?? '')
    params.setEntryCategory(transaction.splits?.[0]?.categoryId ?? transaction.categoryId ?? '')
    params.setEntryTags((transaction.tags ?? []).join(', '))
    params.setEntrySplitEnabled(Boolean(transaction.splits?.length))
    params.setEntrySplitCategory(transaction.splits?.[1]?.categoryId ?? '')
    params.setEntrySplitAmount(transaction.splits?.[1]
      ? String(transaction.splits[1].amountMinorUnits / (10 ** getCurrencyFractionDigits(transaction.amount.currency))).replace('.', ',')
      : '')
    params.setEntryDate(localDateString(new Date(transaction.occurredAt)))
    params.setInstallmentEnabled(Boolean(transaction.installmentPlan))
    if (transaction.installmentPlan) {
      params.setInstallmentCount(String(transaction.installmentPlan.count))
      params.setInstallmentFirstDueOn(transaction.installmentPlan.firstDueOn)
    }
    params.setShowTransactionForm(true)
    params.setShowAccountForm(false)
    params.setTab('transactions')
    params.setError('')
  }

  return { saveTransaction, editTransaction }
}
