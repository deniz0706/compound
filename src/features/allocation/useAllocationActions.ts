import type { FormEvent } from 'react'
import type { FinancialAccount } from '../../domain/account'
import type { AllocationRule } from '../../domain/allocation'
import { buildAllocationTransfers } from '../../domain/allocation-execution'
import type { CapitalGoal } from '../../domain/capital-goal'
import { localDateNoonIso, localDateString, localMonthKey } from '../../domain/date'
import type { FinancialObligation } from '../../domain/obligation'
import { newRecordMetadata } from '../../domain/record'
import { parseMoneyInput } from '../../domain/money'
import type { FinancialTransaction } from '../../domain/transaction'

interface Params {
  accounts: FinancialAccount[]
  obligations: FinancialObligation[]
  capitalGoals: CapitalGoal[]
  allocationRule: AllocationRule | null
  incomeAllocationPrompt: FinancialTransaction | null
  allocationAmount: string
  allocationSourceAccount: string
  allocationEmergencyGoal: string
  allocationInvestmentGoal: string
  spendingPercent: string
  emergencyPercent: string
  investmentPercent: string
  setAllocationRule: (rule: AllocationRule) => void
  setIncomeAllocationPrompt: (value: null) => void
  setAllocationAmount: (value: string) => void
  setError: (message: string) => void
  saveRule: (rule: AllocationRule) => Promise<void>
  saveTransfers: (transfers: FinancialTransaction[]) => Promise<void>
  reload: () => Promise<void>
}

const DEFAULT_RULE = { spendingBasisPoints: 5000, emergencyBasisPoints: 2000, investmentBasisPoints: 3000 }

export function useAllocationActions(params: Params) {
  async function saveAllocationRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    params.setError('')
    try {
      const spending = Math.round(Number(params.spendingPercent) * 100)
      const emergency = Math.round(Number(params.emergencyPercent) * 100)
      const investment = Math.round(Number(params.investmentPercent) * 100)
      if (![spending, emergency, investment].every(Number.isInteger) || spending < 0 || emergency < 0 || investment < 0 || spending + emergency + investment !== 10000) {
        throw new Error('Yüzdelerin toplamı tam olarak %100 olmalı.')
      }
      const now = new Date()
      const rule: AllocationRule = {
        ...(params.allocationRule ?? { ...newRecordMetadata(now), id: 'default-try-allocation' }),
        currency: 'TRY', spendingBasisPoints: spending, emergencyBasisPoints: emergency, investmentBasisPoints: investment,
        updated_at: now.toISOString(), deleted_at: null
      }
      await params.saveRule(rule)
      params.setAllocationRule(rule)
    } catch (cause) {
      params.setError(cause instanceof Error ? cause.message : 'Dağılım kuralı kaydedilemedi.')
    }
  }

  async function applyIncomeAllocationPrompt() {
    const income = params.incomeAllocationPrompt
    if (!income) return
    try {
      const todayKey = localDateString()
      const due = params.obligations
        .filter(item => item.status === 'pending' && item.deleted_at === null &&
          item.amount.currency === income.amount.currency && item.dueOn >= todayKey &&
          item.dueOn.slice(0, 7) === localMonthKey())
        .map(item => item.amount)
      const source = params.accounts.find(item => item.id === income.accountId)
      if (!source) throw new Error('Gelirin kaydedildiği kaynak hesap artık kullanılamıyor.')
      const result = buildAllocationTransfers({
        amount: income.amount, obligations: due, rule: params.allocationRule ?? DEFAULT_RULE,
        sourceAccount: source,
        emergencyGoal: params.capitalGoals.find(item => item.id === params.allocationEmergencyGoal),
        investmentGoal: params.capitalGoals.find(item => item.id === params.allocationInvestmentGoal),
        accounts: params.accounts, occurredAt: localDateNoonIso(todayKey),
        note: 'Gelir sonrası dağılım önerisi kullanıcı onayıyla uygulandı.'
      })
      if (result.transfers.length) await params.saveTransfers(result.transfers)
      params.setIncomeAllocationPrompt(null)
      await params.reload()
    } catch (cause) {
      params.setError(cause instanceof Error ? cause.message : 'Gelir dağılımı uygulanamadı.')
    }
  }

  async function executeAllocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    params.setError('')
    try {
      const amount = parseMoneyInput(params.allocationAmount, 'TRY')
      if (amount.minorUnits <= 0) throw new Error('Dağıtılacak tutar sıfırdan büyük olmalı.')
      const source = params.accounts.find(item => item.id === params.allocationSourceAccount)
      if (!source) throw new Error('Geçerli bir kaynak hesabı seç.')
      const result = buildAllocationTransfers({
        amount, rule: params.allocationRule ?? DEFAULT_RULE, sourceAccount: source,
        emergencyGoal: params.capitalGoals.find(item => item.id === params.allocationEmergencyGoal),
        investmentGoal: params.capitalGoals.find(item => item.id === params.allocationInvestmentGoal),
        accounts: params.accounts, occurredAt: new Date().toISOString(),
        note: 'Para dağılımı ekranından kullanıcı onayıyla oluşturuldu.'
      })
      if (!result.transfers.length) throw new Error('Acil durum ve yatırım yüzdeleri sıfır; aktarılacak hedef payı yok.')
      await params.saveTransfers(result.transfers)
      params.setAllocationAmount('')
      await params.reload()
    } catch (cause) {
      params.setError(cause instanceof Error ? cause.message : 'Dağıtım transferleri oluşturulamadı.')
    }
  }

  return { saveAllocationRule, applyIncomeAllocationPrompt, executeAllocation }
}
