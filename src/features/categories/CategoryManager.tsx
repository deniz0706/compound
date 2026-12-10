import type { FormEvent } from 'react'
import {
  ArrowLeftRight, BriefcaseBusiness, CarFront, ChartNoAxesCombined, Clapperboard,
  Coffee, Dumbbell, Gamepad2, Gift, GraduationCap, HeartPulse, House, PawPrint,
  Pencil, Plus, Receipt, Shapes, ShoppingBasket, Shirt, Utensils, Wallet, X,
  type LucideIcon
} from 'lucide-react'
import type { CategoryKind, FinancialCategory } from '../../domain/category'

const ICON_OPTIONS: Array<{ name: string; label: string; Icon: LucideIcon }> = [
  { name: 'shapes', label: 'Genel', Icon: Shapes },
  { name: 'shopping-basket', label: 'Market', Icon: ShoppingBasket },
  { name: 'car-front', label: 'Ulaşım', Icon: CarFront },
  { name: 'house', label: 'Ev', Icon: House },
  { name: 'receipt', label: 'Fatura', Icon: Receipt },
  { name: 'heart-pulse', label: 'Sağlık', Icon: HeartPulse },
  { name: 'graduation-cap', label: 'Eğitim', Icon: GraduationCap },
  { name: 'utensils', label: 'Yemek', Icon: Utensils },
  { name: 'clapperboard', label: 'Eğlence', Icon: Clapperboard },
  { name: 'wallet', label: 'Para', Icon: Wallet },
  { name: 'briefcase-business', label: 'İş', Icon: BriefcaseBusiness },
  { name: 'chart-no-axes-combined', label: 'Yatırım', Icon: ChartNoAxesCombined },
  { name: 'coffee', label: 'Kafe', Icon: Coffee },
  { name: 'paw-print', label: 'Evcil hayvan', Icon: PawPrint },
  { name: 'gamepad-2', label: 'Oyun', Icon: Gamepad2 },
  { name: 'gift', label: 'Hediye', Icon: Gift },
  { name: 'shirt', label: 'Giyim', Icon: Shirt },
  { name: 'dumbbell', label: 'Spor', Icon: Dumbbell }
]

const COLOR_OPTIONS = [
  '#9299A3', '#78A88B', '#79A7C8', '#B69AD8', '#D3A66D',
  '#D88787', '#7DAFC0', '#D39A72', '#70B995', '#D4B85E',
  '#C28BA8', '#6FA6A0'
]

interface CategoryManagerProps {
  categories: FinancialCategory[]
  showForm: boolean
  editingCategoryId: string | null
  onToggleForm: () => void
  name: string
  onNameChange: (value: string) => void
  kind: CategoryKind
  onKindChange: (value: CategoryKind) => void
  parentId: string
  onParentChange: (value: string) => void
  color: string
  onColorChange: (value: string) => void
  icon: string
  onIconChange: (value: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onEdit: (category: FinancialCategory) => void
  onMerge: (id: string) => void
  onArchive: (id: string) => void
}

export function CategoryManager(props: CategoryManagerProps) {
  const activeCategories = props.categories.filter(category => category.archivedAt === null)
  const renderGroup = (kind: CategoryKind, title: string) => {
    const items = activeCategories.filter(category => category.kind === kind)
    return <div className="category-group">
      <h3>{title}<span>{items.length}</span></h3>
      {items.length ? <div className="category-list">{items.map(category => {
        const Icon = ICON_OPTIONS.find(option => option.name === category.icon)?.Icon ?? Shapes
        const parent = category.parentId ? props.categories.find(item => item.id === category.parentId) : undefined
        return <article className="category-list-item" key={category.id}>
          <span className="category-icon-preview" style={{ color: category.color, backgroundColor: category.color + '20' }}><Icon size={17}/></span>
          <span className="category-list-name"><b>{category.name}</b><small>{parent ? parent.name + ' alt kategorisi' : category.isSystem ? 'Standart kategori' : 'Ana kategori'}</small></span>
          <button className="delete-button" onClick={() => props.onEdit(category)} aria-label={category.name + ' kategorisini düzenle'} title="Düzenle"><Pencil size={14}/></button>
          {!category.isSystem && <>
            <button className="delete-button" onClick={() => props.onMerge(category.id)} aria-label={category.name + ' kategorisini birleştir'} title="Birleştir"><ArrowLeftRight size={14}/></button>
            <button className="delete-button" onClick={() => props.onArchive(category.id)} aria-label={category.name + ' kategorisini arşivle'} title="Arşivle"><X size={14}/></button>
          </>}
        </article>
      })}</div> : <p className="category-empty">Henüz kategori eklenmemiş.</p>}
    </div>
  }

  return (
    <section className="category-manager panel-card">
      <div className="panel-title">
        <div><h2>Kategoriler</h2><p>Gelir ve giderlerini düzenle. Standart kategoriler de buradan değiştirilebilir.</p></div>
        <button className="subtle-button" onClick={props.onToggleForm}><Plus size={14}/>{props.editingCategoryId ? 'Yeni kategori' : 'Kategori ekle'}</button>
      </div>
      {props.showForm && <form className="category-form" onSubmit={props.onSubmit}>
        <div className="category-form-heading"><b>{props.editingCategoryId ? 'Kategoriyi düzenle' : 'Yeni kategori'}</b><span>İkon ve rengi aşağıdaki hazır seçeneklerden seç.</span></div>
        <label>Kategori adı<input value={props.name} onChange={event => props.onNameChange(event.target.value)} placeholder="Örn. Evcil hayvan" maxLength={32} minLength={2} required/></label>
        <div className="form-row">
          <label>Tür<select value={props.kind} onChange={event => props.onKindChange(event.target.value as CategoryKind)}><option value="expense">Gider</option><option value="income">Gelir</option></select></label>
          <label>Üst kategori<select value={props.parentId} onChange={event => props.onParentChange(event.target.value)}><option value="">Ana kategori</option>{activeCategories.filter(item => item.kind === props.kind && item.id !== props.editingCategoryId).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        </div>
        <fieldset className="category-choice-field"><legend>Renk</legend><div className="category-color-options">{COLOR_OPTIONS.map(option => <button key={option} type="button" className={'category-color-choice' + (props.color === option ? ' selected' : '')} style={{ backgroundColor: option }} onClick={() => props.onColorChange(option)} aria-label={'Renk ' + option} aria-pressed={props.color === option}/>)}</div></fieldset>
        <fieldset className="category-choice-field"><legend>İkon</legend><div className="category-icon-options">{ICON_OPTIONS.map(option => <button key={option.name} type="button" className={'category-icon-choice' + (props.icon === option.name ? ' selected' : '')} onClick={() => props.onIconChange(option.name)} aria-pressed={props.icon === option.name}><option.Icon size={17}/><span>{option.label}</span></button>)}</div></fieldset>
        <div className="form-actions"><button type="button" className="secondary-button" onClick={props.onToggleForm}>Vazgeç</button><button className="primary-button" type="submit">{props.editingCategoryId ? 'Değişiklikleri kaydet' : 'Kategori oluştur'}</button></div>
      </form>}
      {renderGroup('expense', 'Gider kategorileri')}
      {renderGroup('income', 'Gelir kategorileri')}
    </section>
  )
}
