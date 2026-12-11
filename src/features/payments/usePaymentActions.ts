import type { Dispatch, FormEvent, SetStateAction } from 'react'
import type { FinancialObligation } from '../../domain/obligation'
import type { FinancialTransaction } from '../../domain/transaction'
import type { CurrencyCode } from '../../domain/money'
import { parseMoneyInput } from '../../domain/money'
import { newRecordMetadata } from '../../domain/record'
import { getInstallmentPaidMinorUnits } from '../../domain/installment-plan'

interface Params {
  transactions: FinancialTransaction[]
  obligationTitle: string
  obligationAmount: string
  obligationCurrency: CurrencyCode
  obligationDueOn: string
  obligationAccount: string
  setObligationTitle: Dispatch<SetStateAction<string>>
  setObligationAmount: Dispatch<SetStateAction<string>>
  setObligationAccount: Dispatch<SetStateAction<string>>
  setShowObligationForm: Dispatch<SetStateAction<boolean>>
  setError: (message: string) => void
  persistObligation: (item: FinancialObligation) => Promise<void>
  deleteObligationRecord: (id: string) => Promise<void>
  persistTransaction: (item: FinancialTransaction) => Promise<void>
  reconcilePayment: (id: string) => Promise<{ allocatedMinorUnits: number; installmentCount: number }>
  unreconcilePayment: (id: string) => Promise<number>
  reload: () => Promise<void>
}

export function usePaymentActions(params: Params) {
  const saveObligation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    params.setError('')
    try {
      const parsed = parseMoneyInput(params.obligationAmount, params.obligationCurrency)
      if (parsed.minorUnits <= 0) throw new Error('Ödeme tutarı sıfırdan büyük olmalı.')
      const obligation: FinancialObligation = {
        ...newRecordMetadata(), title: params.obligationTitle.trim(), amount: parsed,
        dueOn: params.obligationDueOn, accountId: params.obligationAccount || null,
        status: 'pending', note: null
      }
      await params.persistObligation(obligation)
      params.setObligationTitle('')
      params.setObligationAmount('')
      params.setObligationAccount('')
      params.setShowObligationForm(false)
      await params.reload()
    } catch (cause) {
      params.setError(cause instanceof Error ? cause.message : 'Ödeme kaydedilemedi.')
    }
  }

  const updateObligationStatus = async (item: FinancialObligation, status: FinancialObligation['status']) => {
    await params.persistObligation({ ...item, status, updated_at: new Date().toISOString() })
    await params.reload()
  }

  const deleteObligation = async (id: string) => {
    await params.deleteObligationRecord(id)
    await params.reload()
  }

  const updateInstallmentStatus = async (transaction: FinancialTransaction, index: number, status: 'pending' | 'paid') => {
    if (!transaction.installmentPlan) return
    const target = transaction.installmentPlan.installments[index]
    const matchedAmount = getInstallmentPaidMinorUnits(target)
    if (status === 'paid' && target.payments?.length && matchedAmount < target.amountMinorUnits) {
      params.setError('Kısmi transfer eşleştirmesi bulunan taksit, kalan tutar ödenmeden tamamen ödendi işaretlenemez.')
      return
    }
    if (status === 'pending' && matchedAmount === target.amountMinorUnits && matchedAmount > 0) {
      params.setError('Bu taksit gerçek bir kart transferiyle tamamen eşleştirilmiş. Önce eşleşmeyi kaldır.')
      return
    }
    const installments = transaction.installmentPlan.installments.map((item, itemIndex) =>
      itemIndex === index ? { ...item, status, paidAt: status === 'paid' ? new Date().toISOString() : null } : item
    )
    await params.persistTransaction({
      ...transaction,
      installmentPlan: { ...transaction.installmentPlan, installments },
      updated_at: new Date().toISOString()
    })
    await params.reload()
  }

  const reconcileInstallmentPayment = async (payment: FinancialTransaction) => {
    const result = await params.reconcilePayment(payment.id)
    await params.reload()
    return result
  }

  const unreconcileInstallmentPayment = async (payment: FinancialTransaction) => {
    const count = await params.unreconcilePayment(payment.id)
    await params.reload()
    return count
  }

  return { saveObligation, updateObligationStatus, deleteObligation, updateInstallmentStatus, reconcileInstallmentPayment, unreconcileInstallmentPayment }
}
