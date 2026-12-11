import type { Dispatch, FormEvent, SetStateAction } from 'react'
import type { FinancialCategory, CategoryKind } from '../../domain/category'
import { newRecordMetadata } from '../../domain/record'

interface Params {
  categories: FinancialCategory[]
  categoryName: string
  categoryKind: CategoryKind
  categoryParentId: string
  categoryColor: string
  categoryIcon: string
  editingCategoryId: string | null
  showCategoryForm: boolean
  setCategoryName: Dispatch<SetStateAction<string>>
  setCategoryKind: Dispatch<SetStateAction<CategoryKind>>
  setCategoryParentId: Dispatch<SetStateAction<string>>
  setCategoryColor: Dispatch<SetStateAction<string>>
  setCategoryIcon: Dispatch<SetStateAction<string>>
  setEditingCategoryId: Dispatch<SetStateAction<string | null>>
  setShowCategoryForm: Dispatch<SetStateAction<boolean>>
  setError: (message: string) => void
  persistCategory: (category: FinancialCategory) => Promise<void>
  archiveCategory: (id: string) => Promise<void>
  mergeCategories: (sourceId: string, targetId: string) => Promise<void>
  reload: () => Promise<void>
}

export function useCategoryManagementActions(params: Params) {
  const saveCategory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    params.setError('')
    try {
      const name = params.categoryName.trim()
      const existing = params.categories.find(item => item.id === params.editingCategoryId)
      const now = new Date()
      const category: FinancialCategory = {
        ...(existing ?? newRecordMetadata(now)),
        name, kind: params.categoryKind, parentId: params.categoryParentId || null,
        color: params.categoryColor, icon: params.categoryIcon,
        sortOrder: existing?.sortOrder ?? params.categories.filter(item => item.kind === params.categoryKind).length + 1,
        archivedAt: null, isSystem: existing?.isSystem ?? false,
        updated_at: now.toISOString(), deleted_at: null
      }
      await params.persistCategory(category)
      params.setCategoryParentId('')
      params.setCategoryColor('#9299A3')
      params.setCategoryIcon('shapes')
      params.setCategoryName('')
      params.setEditingCategoryId(null)
      params.setShowCategoryForm(false)
      await params.reload()
    } catch (cause) {
      params.setError(cause instanceof Error ? cause.message : 'Kategori kaydedilemedi.')
    }
  }

  const deleteCategory = async (id: string) => {
    try { await params.archiveCategory(id); await params.reload() }
    catch (cause) { params.setError(cause instanceof Error ? cause.message : 'Kategori arşivlenemedi.') }
  }

  const editCategory = (category: FinancialCategory) => {
    params.setEditingCategoryId(category.id)
    params.setCategoryName(category.name)
    params.setCategoryKind(category.kind)
    params.setCategoryParentId(category.parentId ?? '')
    params.setCategoryColor(category.color)
    params.setCategoryIcon(category.icon)
    params.setShowCategoryForm(true)
  }

  const toggleCategoryForm = () => {
    if (params.showCategoryForm) {
      params.setShowCategoryForm(false)
      params.setEditingCategoryId(null)
      params.setCategoryName('')
      params.setCategoryParentId('')
      params.setCategoryColor('#9299A3')
      params.setCategoryIcon('shapes')
      return
    }
    params.setEditingCategoryId(null)
    params.setCategoryName('')
    params.setCategoryParentId('')
    params.setCategoryColor('#9299A3')
    params.setCategoryIcon('shapes')
    params.setCategoryKind('expense')
    params.setShowCategoryForm(true)
  }

  const mergeCategory = async (id: string) => {
    const source = params.categories.find(item => item.id === id)
    if (!source || source.isSystem) return
    const targetName = window.prompt('Birleştirilecek hedef kategori adını yaz')
    if (!targetName) return
    const target = params.categories.find(item =>
      item.kind === source.kind && item.id !== id && item.archivedAt === null &&
      item.name.toLocaleLowerCase('tr-TR') === targetName.trim().toLocaleLowerCase('tr-TR')
    )
    if (!target) { params.setError('Aynı türde aktif hedef kategori bulunamadı.'); return }
    if (!window.confirm(source.name + ' kategorisindeki tüm kayıtlar ' + target.name + ' kategorisine taşınacak. Devam edilsin mi?')) return
    try { await params.mergeCategories(id, target.id); await params.reload() }
    catch (cause) { params.setError(cause instanceof Error ? cause.message : 'Kategoriler birleştirilemedi.') }
  }

  return { saveCategory, deleteCategory, editCategory, toggleCategoryForm, mergeCategory }
}
