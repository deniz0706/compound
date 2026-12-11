import type { Dispatch, FormEvent, SetStateAction } from 'react'
import type { FinancialAccount } from '../../domain/account'
import type { CapitalGoal, CapitalGoalKind } from '../../domain/capital-goal'
import { formatMoney, parseMoneyInput } from '../../domain/money'
import { newRecordMetadata } from '../../domain/record'

interface Params {
  accounts: FinancialAccount[]
  capitalGoals: CapitalGoal[]
  goalName: string
  goalKind: CapitalGoalKind
  goalTarget: string
  goalAccountId: string
  goalTargetDate: string
  editingGoalId: string | null
  setGoalName: Dispatch<SetStateAction<string>>
  setGoalTarget: Dispatch<SetStateAction<string>>
  setGoalTargetDate: Dispatch<SetStateAction<string>>
  setGoalAccountId: Dispatch<SetStateAction<string>>
  setGoalKind: Dispatch<SetStateAction<CapitalGoalKind>>
  setEditingGoalId: Dispatch<SetStateAction<string | null>>
  setShowGoalForm: Dispatch<SetStateAction<boolean>>
  setError: (message: string) => void
  persistGoal: (goal: CapitalGoal, accounts: FinancialAccount[]) => Promise<void>
  deleteGoalRecord: (id: string) => Promise<void>
  reload: () => Promise<void>
}

export function useCapitalGoalActions(params: Params) {
  const editCapitalGoal = (goal: CapitalGoal) => {
    params.setEditingGoalId(goal.id)
    params.setGoalName(goal.name)
    params.setGoalKind(goal.kind)
    params.setGoalTarget(formatMoney(goal.target).replace(/[^0-9,.]/g, '').trim())
    params.setGoalAccountId(goal.accountId)
    params.setGoalTargetDate(goal.targetDate ?? '')
    params.setShowGoalForm(true)
  }

  const saveCapitalGoal = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    params.setError('')
    try {
      const account = params.accounts.find(item => item.id === params.goalAccountId)
      if (!account) throw new Error('Önce bir hedef hesabı seç.')
      const existing = params.capitalGoals.find(item => item.id === params.editingGoalId)
      const now = new Date()
      const goal: CapitalGoal = {
        ...(existing ?? newRecordMetadata(now)),
        name: params.goalName.trim(), kind: params.goalKind,
        target: parseMoneyInput(params.goalTarget, account.openingBalance.currency),
        accountId: account.id, targetDate: params.goalTargetDate || null,
        updated_at: now.toISOString(), deleted_at: null
      }
      await params.persistGoal(goal, params.accounts)
      params.setShowGoalForm(false)
      params.setEditingGoalId(null)
      params.setGoalName('')
      params.setGoalTarget('')
      params.setGoalTargetDate('')
      params.setGoalAccountId('')
      await params.reload()
    } catch (cause) {
      params.setError(cause instanceof Error ? cause.message : 'Sermaye hedefi kaydedilemedi.')
    }
  }

  const deleteCapitalGoal = async (id: string) => {
    await params.deleteGoalRecord(id)
    await params.reload()
  }

  return { editCapitalGoal, saveCapitalGoal, deleteCapitalGoal }
}
