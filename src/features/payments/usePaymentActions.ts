import type { Dispatch, FormEvent, SetStateAction } from 'react'
import type { FinancialObligation } from '../../domain/obligation'
import type { FinancialTransaction } from '../../domain/transaction'
import type { CurrencyCode } from '../../domain/money'
import { parseMoneyInput } from '../../domain/money'
import { newRecordMetadata } from '../../domain/record'

interface Params {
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
    await params.persistObligation({ ...item, status, manualSettledAt: status === 'paid' ? new Date().toISOString() : null, updated_at: new Date().toISOString() })
    await params.reload()
  }

  const deleteObligation = async (id: string) => {
    await params.deleteObligationRecord(id)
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

  return { saveObligation, updateObligationStatus, deleteObligation, reconcileInstallmentPayment, unreconcileInstallmentPayment }
}
