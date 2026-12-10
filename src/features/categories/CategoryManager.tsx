import type { FormEvent } from 'react'
import { ArrowLeftRight, Pencil, Plus, X } from 'lucide-react'
import type { CategoryKind, FinancialCategory } from '../../domain/category'

interface CategoryManagerProps {
  categories: FinancialCategory[]
  showForm: boolean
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
  onRename: (id: string) => void
  onMerge: (id: string) => void
  onArchive: (id: string) => void
}

export function CategoryManager(props: CategoryManagerProps) {
  const activeCategories = props.categories.filter(category => category.archivedAt === null)
  return (
    <section className="category-manager panel-card">
      <div className="panel-title">
        <div><h2>Kategoriler</h2><p>Hazır kategorileri düzenle; özel ve alt kategoriler ekle, birleştir veya arşivle.</p></div>
        <button className="subtle-button" onClick={props.onToggleForm}><Plus size={14} /> Kategori ekle</button>
      </div>
      {props.showForm && <form className="category-form" onSubmit={props.onSubmit}>
        <label>Kategori adı<input value={props.name} onChange={event => props.onNameChange(event.target.value)} placeholder="Örn. Evcil hayvan" maxLength={32} minLength={2} required /></label>
        <label>Tür<select value={props.kind} onChange={event => props.onKindChange(event.target.value as CategoryKind)}><option value="expense">Gider</option><option value="income">Gelir</option></select></label>
        <label>Üst kategori<select value={props.parentId} onChange={event => props.onParentChange(event.target.value)}><option value="">Ana kategori</option>{activeCategories.filter(item => item.kind === props.kind).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <div className="form-row">
          <label>Renk<input type="color" value={props.color} onChange={event => props.onColorChange(event.target.value)} /></label>
          <label>İkon adı<input value={props.icon} onChange={event => props.onIconChange(event.target.value)} maxLength={48} required /></label>
        </div>
        <button className="primary-button" type="submit">Kaydet</button>
      </form>}
      {activeCategories.length ? <div className="category-chips">{activeCategories.map(category => <span className="category-chip" key={category.id}>
        {category.name}<small>{category.isSystem ? 'Hazır' : category.parentId ? 'Alt kategori' : 'Özel'} · {category.kind === 'expense' ? 'Gider' : 'Gelir'}</small>
        <button className="delete-button" onClick={() => props.onRename(category.id)} aria-label={category.name + ' kategorisini yeniden adlandır'}><Pencil size={13} /></button>
        {!category.isSystem && <>
          <button className="delete-button" onClick={() => props.onMerge(category.id)} aria-label={category.name + ' kategorisini birleştir'}><ArrowLeftRight size={13} /></button>
          <button className="delete-button" onClick={() => props.onArchive(category.id)} aria-label={category.name + ' kategorisini arşivle'}><X size={13} /></button>
        </>}
      </span>)}</div> : <p className="category-empty">Henüz kategori yok.</p>}
    </section>
  )
}
