import {
  BriefcaseBusiness, CarFront, ChartNoAxesCombined, Clapperboard, Coffee, Dumbbell,
  Gamepad2, Gift, GraduationCap, HeartPulse, House, PawPrint, Receipt, Shapes,
  Shirt, ShoppingBasket, Utensils, Wallet
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { FinancialCategory, CategoryKind } from '../../domain/category'

const ICONS: Record<string, LucideIcon> = {
  shapes: Shapes,
  'shopping-basket': ShoppingBasket,
  'car-front': CarFront,
  house: House,
  receipt: Receipt,
  'heart-pulse': HeartPulse,
  'graduation-cap': GraduationCap,
  utensils: Utensils,
  clapperboard: Clapperboard,
  wallet: Wallet,
  'briefcase-business': BriefcaseBusiness,
  'chart-no-axes-combined': ChartNoAxesCombined,
  coffee: Coffee,
  'paw-print': PawPrint,
  'gamepad-2': Gamepad2,
  gift: Gift,
  shirt: Shirt,
  dumbbell: Dumbbell
}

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
  const selected = options.find(category => category.id === value)
  const SelectedIcon = selected ? ICONS[selected.icon] ?? Shapes : Shapes

  return (
    <div className="category-picker">
      <span className="category-picker-preview" style={{ color: selected?.color ?? '#9299A3', backgroundColor: (selected?.color ?? '#9299A3') + '20' }}><SelectedIcon size={16}/></span>
      <select value={value} onChange={event => onChange(event.target.value)} required={required}>
        {allowNone && <option value="">{noneLabel}</option>}
        {options.map(category => {
          const parent = category.parentId ? categories.find(item => item.id === category.parentId) : undefined
          return <option key={category.id} value={category.id}>
            {parent ? '↳ ' : ''}{category.name}
          </option>
        })}
      </select>
    </div>
  )
}
