import type { FinancialCategory, CategoryKind } from '../../domain/category'

interface CategoryPickerProps {
  categories: FinancialCategory[]
  kind: CategoryKind
  value: string
  onChange: (categoryId: string) => void
  allowNone?: boolean
  noneLabel?: string
  required?: boolean
}

export function CategoryPicker({
  categories,
  kind,
  value,
  onChange,
  allowNone = false,
  noneLabel = 'Kategori seçilmedi',
  required = false
}: CategoryPickerProps) {
  const options = categories
    .filter(category => category.kind === kind && category.deleted_at === null &&
      (category.archivedAt === null || category.id === value))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'tr'))

  return (
    <select value={value} onChange={event => onChange(event.target.value)} required={required}>
      {allowNone && <option value="">{noneLabel}</option>}
      {options.map(category => {
        const parent = category.parentId ? categories.find(item => item.id === category.parentId) : undefined
        return <option key={category.id} value={category.id}>
          {parent ? '↳ ' : ''}{category.name}
        </option>
      })}
    </select>
  )
}
