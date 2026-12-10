import { useCallback, useEffect, useState } from 'react'
import type { FinancialCategory } from '../../domain/category'
import { IndexedDbCategoryRepository } from '../../infrastructure/database/category-repository'

const repository = new IndexedDbCategoryRepository()

export function useCategories() {
  const [categories, setCategories] = useState<FinancialCategory[]>([])
  const [loadingCategories, setLoadingCategories] = useState(true)

  const reloadCategories = useCallback(async () => {
    setCategories(await repository.findAll())
    setLoadingCategories(false)
  }, [])

  const saveCategory = useCallback(async (category: FinancialCategory) => {
    await repository.save(category)
    await reloadCategories()
  }, [reloadCategories])

  const renameCategory = useCallback(async (id: string, name: string) => {
    await repository.rename(id, name)
    await reloadCategories()
  }, [reloadCategories])

  const archiveCategory = useCallback(async (id: string) => {
    await repository.archive(id)
    await reloadCategories()
  }, [reloadCategories])

  const mergeCategories = useCallback(async (sourceId: string, targetId: string) => {
    await repository.merge(sourceId, targetId)
    await reloadCategories()
  }, [reloadCategories])

  useEffect(() => {
    void reloadCategories().catch(() => setLoadingCategories(false))
  }, [reloadCategories])

  return {
    categories,
    loadingCategories,
    reloadCategories,
    saveCategory,
    renameCategory,
    archiveCategory,
    mergeCategories
  }
}
