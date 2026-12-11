import type { Dispatch, FormEvent, SetStateAction } from 'react'
import type { CategoryBudget } from '../../domain/budget'
import { parseMoneyInput } from '../../domain/money'
import { newRecordMetadata } from '../../domain/record'
import { localMonthKey } from '../../domain/date'

interface Params {
  budgets: CategoryBudget[]
  budgetAmount: string
  budgetCategory: string
  budgetIncludeDescendants: boolean
  editingBudgetId: string | null
  monthPrefix: string
  setBudgetAmount: Dispatch<SetStateAction<string>>
  setBudgetCategory: Dispatch<SetStateAction<string>>
  setBudgetIncludeDescendants: Dispatch<SetStateAction<boolean>>
  setEditingBudgetId: Dispatch<SetStateAction<string | null>>
  setShowBudgetForm: Dispatch<SetStateAction<boolean>>
  setError: (message: string) => void
  persistBudget: (budget: CategoryBudget) => Promise<void>
  deleteBudgetRecord: (id: string) => Promise<void>
  reload: () => Promise<void>
}

export function useBudgetActions(params: Params) {
  const saveBudget = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    params.setError('')
    try {
      const parsed = parseMoneyInput(params.budgetAmount, 'TRY')
      if (parsed.minorUnits <= 0) throw new Error('Bütçe limiti sıfırdan büyük olmalı.')
      const now = new Date()
      const startsOn = localMonthKey(now) + '-01'
      const editing = params.editingBudgetId ? params.budgets.find(item => item.id === params.editingBudgetId) : undefined
      const duplicate = params.budgets.find(item => item.startsOn.slice(0, 7) === params.monthPrefix && item.categoryId === params.budgetCategory && item.id !== params.editingBudgetId)
      if (duplicate && editing) throw new Error('Bu kategori için zaten bir bütçe var. Önce mevcut bütçeyi düzenle.')
      const existing = editing ?? duplicate
      const budget: CategoryBudget = {
        ...(existing ? { ...existing, updated_at: now.toISOString() } : newRecordMetadata(now)),
        categoryId: params.budgetCategory, amount: parsed, period: 'monthly',
        startsOn, includeDescendants: params.budgetIncludeDescendants
      }
      await params.persistBudget(budget)
      params.setBudgetAmount('')
      params.setBudgetIncludeDescendants(false)
      params.setEditingBudgetId(null)
      params.setShowBudgetForm(false)
      await params.reload()
    } catch (cause) {
      params.setError(cause instanceof Error ? cause.message : 'Bütçe kaydedilemedi.')
    }
  }

  const editBudget = (budget: CategoryBudget) => {
    params.setEditingBudgetId(budget.id)
    params.setBudgetCategory(budget.categoryId)
    params.setBudgetIncludeDescendants(Boolean(budget.includeDescendants))
    params.setBudgetAmount(String(budget.amount.minorUnits / 100).replace('.', ','))
    params.setShowBudgetForm(true)
    params.setError('')
  }

  const deleteBudget = async (id: string) => {
    await params.deleteBudgetRecord(id)
    await params.reload()
  }

  return { saveBudget, editBudget, deleteBudget }
}
