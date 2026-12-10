import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { FinancialAccount } from '../../domain/account'
import { getCurrencyFractionDigits, parseMoneyInput } from '../../domain/money'
import { localDateNoonIso, localDateString } from '../../domain/date'
import { newRecordMetadata } from '../../domain/record'
import { getDueRecurringOccurrences, type RecurringFrequency, type RecurringTransaction } from '../../domain/recurring-transaction'
import type { FinancialTransaction, TransactionKind } from '../../domain/transaction'
import { IndexedDbRecurringTransactionRepository } from '../../infrastructure/database/recurring-transaction-repository'

const recurringRepo = new IndexedDbRecurringTransactionRepository()

interface UseRecurringTransactionsOptions {
  accounts: FinancialAccount[]
  recurringItems: RecurringTransaction[]
  loading: boolean
  reload: () => Promise<void>
  setError: (message: string) => void
}

export function useRecurringTransactions({ accounts, recurringItems, loading, reload, setError }: UseRecurringTransactionsOptions) {
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('')
  const [accountId, setAccountId] = useState('')
  const [kind, setKind] = useState<TransactionKind>('expense')
  const [destinationAccountId, setDestinationAccountId] = useState('')
  const [autoPost, setAutoPost] = useState(false)
  const [categoryId, setCategoryId] = useState('')
  const [frequency, setFrequency] = useState<RecurringFrequency>('monthly')
  const [interval, setInterval] = useState('1')
  const [startDate, setStartDate] = useState(localDateString())
  const [endDate, setEndDate] = useState('')
  const [recordingId, setRecordingId] = useState<string | null>(null)
  const [recordAmount, setRecordAmount] = useState('')
  const [recordDate, setRecordDate] = useState('')
  const autoPostStarted = useRef(false)

  const closeForm = () => {
    setShowForm(false)
    setEditingId(null)
  }

  const openNewForm = () => {
    setEditingId(null)
    setTitle('')
    setAmount('')
    setAccountId(accounts.find(item => item.type !== 'credit')?.id ?? '')
    setDestinationAccountId('')
    setAutoPost(false)
    setKind('expense')
    setCategoryId('')
    setFrequency('monthly')
    setInterval('1')
    setStartDate(localDateString())
    setEndDate('')
    setShowForm(value => !value)
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      const selected = accounts.find(account => account.id === accountId)
      if (!selected || (selected.type === 'credit' && kind !== 'expense')) throw new Error('Kredi kartı yalnızca tekrarlayan gider hesabı olabilir.')
      const parsed = parseMoneyInput(amount, selected.openingBalance.currency)
      if (parsed.minorUnits <= 0) throw new Error('Tutar sıfırdan büyük olmalı.')
      const destination = kind === 'transfer' ? accounts.find(account => account.id === destinationAccountId) : null
      if (kind === 'transfer' && (!destination || destination.id === selected.id || destination.type === 'credit' || destination.openingBalance.currency !== parsed.currency)) throw new Error('Transfer için farklı, aynı para biriminde ve kredi kartı olmayan hedef hesap seç.')
      const existing = recurringItems.find(item => item.id === editingId)
      const start = new Date(startDate + 'T12:00:00')
      if (Number.isNaN(start.getTime())) throw new Error('Başlangıç tarihi geçersiz.')
      const item: RecurringTransaction = {
        ...(existing ?? newRecordMetadata()),
        title: title.trim(),
        kind,
        amount: parsed,
        accountId: selected.id,
        destinationAccountId: destination?.id ?? null,
        categoryId: kind === 'transfer' ? null : categoryId || null,
        frequency,
        interval: Number(interval),
        nextDueOn: existing ? existing.nextDueOn : startDate,
        anchorDay: existing ? existing.anchorDay : start.getDate(),
        anchorMonth: existing ? existing.anchorMonth : start.getMonth() + 1,
        endDate: endDate || null,
        status: existing?.status ?? 'active',
        autoPost,
        note: null,
        updated_at: new Date().toISOString(),
        deleted_at: null
      }
      await recurringRepo.save(item)
      closeForm()
      setTitle('')
      setAmount('')
      setEndDate('')
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Tekrarlayan kayıt kaydedilemedi.')
    }
  }

  function edit(item: RecurringTransaction) {
    setEditingId(item.id)
    setTitle(item.title)
    setAmount(String(item.amount.minorUnits / (10 ** getCurrencyFractionDigits(item.amount.currency))).replace('.', ','))
    setAccountId(item.accountId)
    setKind(item.kind)
    setDestinationAccountId(item.destinationAccountId ?? '')
    setAutoPost(Boolean(item.autoPost))
    setCategoryId(item.categoryId ?? '')
    setFrequency(item.frequency)
    setInterval(String(item.interval))
    setStartDate(item.nextDueOn)
    setEndDate(item.endDate ?? '')
    setShowForm(true)
    setError('')
  }

  function record(item: RecurringTransaction) {
    setRecordingId(item.id)
    setRecordAmount(String(item.amount.minorUnits / (10 ** getCurrencyFractionDigits(item.amount.currency))).replace('.', ','))
    setRecordDate(item.nextDueOn)
    setError('')
  }

  function cancelRecord() {
    setRecordingId(null)
    setRecordAmount('')
    setRecordDate('')
  }

  async function postOccurrence(item: RecurringTransaction, amountInput: string, actualDate = item.nextDueOn) {
    try {
      const actualAmount = parseMoneyInput(amountInput, item.amount.currency)
      if (actualAmount.minorUnits <= 0) throw new Error('Gerçekleşen tutar sıfırdan büyük olmalı.')
            const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(actualDate)
      const dateCheck = dateParts ? new Date(Date.UTC(Number(dateParts[1]), Number(dateParts[2]) - 1, Number(dateParts[3]))) : null
      if (!dateParts || !dateCheck || dateCheck.toISOString().slice(0, 10) !== actualDate) throw new Error('Gerçekleşme tarihi geçersiz.')
      const transaction: FinancialTransaction = {
        ...newRecordMetadata(),
        kind: item.kind,
        amount: actualAmount,
        title: item.title,
        categoryId: item.categoryId,
        accountId: item.accountId,
        destinationAccountId: item.destinationAccountId ?? null,
        occurredAt: localDateNoonIso(actualDate),
        note: item.note,
        recurringTemplateId: item.id,
        recurringOccurrenceDate: item.nextDueOn
      }
      await recurringRepo.recordNextDue(item.id, transaction)
      cancelRecord()
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Tekrarlayan işlem oluşturulamadı.')
    }
  }

  async function confirmRecord(item: RecurringTransaction) {
    await postOccurrence(item, recordAmount, recordDate)
  }

  async function recordAllDue(dueItems: RecurringTransaction[]) {
    for (const item of dueItems) await postOccurrence(item, String(item.amount.minorUnits / (10 ** getCurrencyFractionDigits(item.amount.currency))).replace('.', ','))
  }

  async function processAutoPost() {
    const todayDate = localDateString()
    let templates = await recurringRepo.findActive()
    const due = getDueRecurringOccurrences(templates, todayDate, 3)
    const dueTemplateIds = new Set(due.map(item => item.templateId))
    for (const templateId of dueTemplateIds) {
      let current = templates.find(item => item.id === templateId)
      let count = 0
      while (current && current.autoPost && current.status === 'active' && current.nextDueOn <= todayDate && count < 3) {
        const transaction: FinancialTransaction = {
          ...newRecordMetadata(),
          kind: current.kind,
          amount: current.amount,
          title: current.title,
          categoryId: current.kind === 'transfer' ? null : current.categoryId,
          accountId: current.accountId,
          destinationAccountId: current.destinationAccountId ?? null,
          occurredAt: localDateNoonIso(current.nextDueOn),
          note: current.note,
          recurringTemplateId: current.id,
          recurringOccurrenceDate: current.nextDueOn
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

  async function skip(item: RecurringTransaction) {
    try {
      await recurringRepo.skipNextDue(item.id)
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Dönem atlanamadı.')
    }
  }

  async function toggle(item: RecurringTransaction) {
    await recurringRepo.save({ ...item, status: item.status === 'active' ? 'paused' : 'active', updated_at: new Date().toISOString() })
    await reload()
  }

  async function remove(id: string) {
    await recurringRepo.softDelete(id)
    await reload()
  }

  useEffect(() => {
    if (loading || autoPostStarted.current) return
    autoPostStarted.current = true
    void processAutoPost()
  }, [loading])

  return {
    showForm, editingId, title, amount, accountId, kind, destinationAccountId, autoPost,
    recordingId, recordAmount, setRecordAmount, recordDate, setRecordDate, confirmRecord, cancelRecord,
    categoryId, frequency, interval, startDate, endDate,
    setTitle, setAmount, setAccountId, setKind: (value: TransactionKind) => { setKind(value); setCategoryId('') },
    setDestinationAccountId, setAutoPost, setCategoryId, setFrequency, setInterval, setStartDate, setEndDate,
    openNewForm, closeForm, save, edit, record, recordAllDue, skip, toggle, remove
  }
}
