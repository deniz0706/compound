import { useMemo, useState, type FormEvent } from 'react'
import { Archive, Coins, Plus, RefreshCw } from 'lucide-react'
import type { AssetHolding, AssetValuation, AssetKind } from '../../domain/asset'
import { calculateAssetValuationValue, parseAssetQuantity } from '../../domain/asset'
import { formatMoney, parseMoneyInput, type CurrencyCode } from '../../domain/money'
import { newRecordMetadata } from '../../domain/record'
import { localDateTimeString } from '../../domain/date'

interface Props {
  holdings: AssetHolding[]
  valuations: AssetValuation[]
  onCreate: (holding: AssetHolding, valuation: AssetValuation) => Promise<void>
  onAddValuation: (valuation: AssetValuation) => Promise<void>
  onArchive: (id: string) => Promise<void>
}

const presets = [
  { label: 'Gram altın · 24 ayar', code: 'gold:gram:24k', unit: 'gram', purity: '24 ayar' },
  { label: 'Gram altın · 22 ayar', code: 'gold:gram:22k', unit: 'gram', purity: '22 ayar' },
  { label: 'Çeyrek altın', code: 'gold:quarter:22k', unit: 'adet', purity: '22 ayar' },
  { label: 'Yarım altın', code: 'gold:half:22k', unit: 'adet', purity: '22 ayar' },
  { label: 'Tam altın', code: 'gold:full:22k', unit: 'adet', purity: '22 ayar' },
  { label: 'Cumhuriyet altını', code: 'gold:republic:22k', unit: 'adet', purity: '22 ayar' }
]

function latestFor(holding: AssetHolding, valuations: AssetValuation[]) {
  return valuations.filter(item => item.deleted_at === null && item.holdingId === holding.id)
    .sort((a,b) => b.effectiveAt.localeCompare(a.effectiveAt) || b.updated_at.localeCompare(a.updated_at))[0]
}

function quantityLabel(scaled: number, unit: string) {
  return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 6 }).format(scaled / 1_000_000) + ' ' + unit
}

export function AssetsPanel({ holdings, valuations, onCreate, onAddValuation, onArchive }: Props) {
  const [showCreate, setShowCreate] = useState(false)
  const [kind, setKind] = useState<AssetKind>('gold')
  const [preset, setPreset] = useState(presets[0].code)
  const [name, setName] = useState(presets[0].label)
  const [unit, setUnit] = useState('gram')
  const [purity, setPurity] = useState('24 ayar')
  const [instrumentCode, setInstrumentCode] = useState(presets[0].code)
  const [quantity, setQuantity] = useState('')
  const [price, setPrice] = useState('')
  const [currency, setCurrency] = useState<CurrencyCode>('TRY')
  const [effectiveAt, setEffectiveAt] = useState(localDateTimeString())
  const [source, setSource] = useState('Manuel giriş')
  const [note, setNote] = useState('')
  const [updatingId, setUpdatingId] = useState('')
  const [updateQuantity, setUpdateQuantity] = useState('')
  const [updatePrice, setUpdatePrice] = useState('')
  const [updateCurrency, setUpdateCurrency] = useState<CurrencyCode>('TRY')
  const [updateDate, setUpdateDate] = useState(localDateTimeString())
  const [updateSource, setUpdateSource] = useState('Manuel giriş')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const active = holdings.filter(item => item.deleted_at === null)
  const latestRows = useMemo(() => active.map(holding => ({ holding, valuation: latestFor(holding, valuations) })), [active, valuations])
  const gold = active.filter(item => item.kind === 'gold').length

  const applyPreset = (code: string) => {
    const item = presets.find(entry => entry.code === code)
    if (!item) return
    setPreset(code); setName(item.label); setUnit(item.unit); setPurity(item.purity); setInstrumentCode(item.code); setKind('gold')
  }

  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setMessage(''); setBusy(true)
    try {
      const now = new Date()
      const holdingMeta = newRecordMetadata(now)
      const valuationMeta = newRecordMetadata(now)
      const holding: AssetHolding = { ...holdingMeta, name: name.trim(), kind, instrumentCode: instrumentCode.trim(), unit: unit.trim(), purity: purity.trim() || null, note: note.trim() || null }
      const valuation: AssetValuation = { ...valuationMeta, holdingId: holding.id, quantityScaled: parseAssetQuantity(quantity), unitPrice: parseMoneyInput(price, currency), effectiveAt: new Date(effectiveAt).toISOString(), sourceLabel: source.trim() || null }
      await onCreate(holding, valuation)
      setShowCreate(false); setQuantity(''); setPrice(''); setNote('')
      setMessage('Varlık ve ilk fiyat kaydı eklendi; net varlığa dahil edildi.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Varlık kaydedilemedi.') }
    finally { setBusy(false) }
  }

  const beginUpdate = (holding: AssetHolding) => {
    const latest = latestFor(holding, valuations)
    setUpdatingId(holding.id)
    setUpdateQuantity(latest ? String(latest.quantityScaled / 1_000_000).replace('.', ',') : '')
    setUpdatePrice(latest ? String(latest.unitPrice.minorUnits / (10 ** (latest.unitPrice.currency === 'JPY' ? 0 : 2))).replace('.', ',') : '')
    setUpdateCurrency(latest?.unitPrice.currency ?? 'TRY')
    setUpdateDate(localDateTimeString())
    setUpdateSource('Manuel giriş')
  }

  const update = async (holding: AssetHolding, event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setMessage(''); setBusy(true)
    try {
      const valuation: AssetValuation = {
        ...newRecordMetadata(), holdingId: holding.id, quantityScaled: parseAssetQuantity(updateQuantity),
        unitPrice: parseMoneyInput(updatePrice, updateCurrency), effectiveAt: new Date(updateDate).toISOString(),
        sourceLabel: updateSource.trim() || null
      }
      await onAddValuation(valuation)
      setUpdatingId(''); setMessage('Yeni miktar ve fiyat snapshotı kaydedildi.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Değerleme kaydedilemedi.') }
    finally { setBusy(false) }
  }

  return <div className="assets-page">
    <div className="section-heading section-heading-top"><div><h2>Altın ve varlıklar</h2><p>Altını ve diğer yatırımlarını miktar × birim fiyat yöntemiyle takip et. Fiyatlar manuel ve tarihçeli saklanır.</p></div><button className="primary-button" onClick={() => setShowCreate(value => !value)}><Plus size={16}/> Varlık ekle</button></div>
    <div className="stat-grid">
      <article className="stat-card"><div className="stat-icon income"><Coins size={18}/></div><span>Takip edilen varlık</span><strong>{active.length}</strong><small>{gold} altın kaydı</small></article>
      <article className="stat-card"><div className="stat-icon"><RefreshCw size={18}/></div><span>Fiyat geçmişi</span><strong>{valuations.filter(item => item.deleted_at === null).length}</strong><small>Her güncelleme ayrı saklanır</small></article>
    </div>
    {showCreate && <form className="entry-form" onSubmit={event => void create(event)}>
      <div className="form-heading"><div><h3>Yeni varlık</h3><p>Altın, hisse, fon, kripto veya özel bir varlık ekle.</p></div></div>
      <div className="form-row"><label>Varlık türü<select value={kind} onChange={event => setKind(event.target.value as AssetKind)}><option value="gold">Altın</option><option value="equity">Hisse senedi</option><option value="fund">Fon</option><option value="crypto">Kripto varlık</option><option value="other">Diğer</option></select></label>{kind === 'gold' ? <label>Altın türü<select value={preset} onChange={event => applyPreset(event.target.value)}>{presets.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}</select></label> : <label>Enstrüman kodu<input value={instrumentCode} onChange={event => setInstrumentCode(event.target.value)} placeholder="Örn. THYAO, TTE, BTC" required maxLength={80}/></label>}</div>
      <div className="form-row"><label>Varlık adı<input value={name} onChange={event => setName(event.target.value)} required maxLength={100}/></label><label>Birim<input value={unit} onChange={event => setUnit(event.target.value)} placeholder="gram, adet, pay" required maxLength={30}/></label></div>
      <div className="form-row"><label>Saflık / açıklama<input value={purity} onChange={event => setPurity(event.target.value)} placeholder="Örn. 22 ayar veya boş" maxLength={30}/></label><label>Miktar<input inputMode="decimal" value={quantity} onChange={event => setQuantity(event.target.value)} placeholder="Örn. 12,5" required/></label></div>
      <div className="form-row"><label>Birim fiyat<input inputMode="decimal" value={price} onChange={event => setPrice(event.target.value)} placeholder="1 gram / 1 pay fiyatı" required/></label><label>Fiyat para birimi<select value={currency} onChange={event => setCurrency(event.target.value)}><option value="TRY">TRY</option><option value="USD">USD</option><option value="EUR">EUR</option></select></label></div>
      <div className="form-row"><label>Fiyatın geçerlilik tarihi<input type="datetime-local" value={effectiveAt} onChange={event => setEffectiveAt(event.target.value)} required/></label><label>Fiyat kaynağı<input value={source} onChange={event => setSource(event.target.value)} maxLength={100} placeholder="Manuel giriş / kuyumcu"/></label></div>
      <label>Not<input value={note} onChange={event => setNote(event.target.value)} maxLength={500} placeholder="İsteğe bağlı"/></label>
      <div className="form-actions"><button type="button" className="secondary-button" onClick={() => setShowCreate(false)}>Vazgeç</button><button className="primary-button" type="submit" disabled={busy}>{busy ? 'Kaydediliyor…' : 'Varlığı kaydet'}</button></div>
    </form>}
    {message && <p className="budget-note" role="status">{message}</p>}
    <div className="section-heading"><div><h2>Portföyüm</h2><p>Her enstrüman kendi birim ve saflık tanımıyla değerlenir.</p></div></div>
    {latestRows.length === 0 ? <div className="empty-state"><div className="empty-icon"><Coins size={21}/></div><b>Henüz varlık eklenmemiş</b><span>Örneğin sahip olduğun gram altını miktarı ve güncel gram fiyatıyla ekleyebilirsin.</span></div> :
      <div className="assets-list">{latestRows.map(({holding, valuation}) => {
        const stale = valuation ? Date.now() - Date.parse(valuation.effectiveAt) > 5 * 24 * 60 * 60 * 1000 : true
        const value = valuation ? calculateAssetValuationValue(valuation) : null
        return <article className="panel-card asset-card" key={holding.id}>
          <div className="panel-title"><div><h3>{holding.name}</h3><p>{holding.kind === 'gold' ? 'Altın' : holding.kind === 'equity' ? 'Hisse' : holding.kind === 'fund' ? 'Fon' : holding.kind === 'crypto' ? 'Kripto' : 'Diğer'} · {holding.instrumentCode} · {holding.purity ?? holding.unit}</p></div><strong>{value ? formatMoney(value) : 'Fiyat yok'}</strong></div>
          {valuation ? <div className="budget-note">{quantityLabel(valuation.quantityScaled, holding.unit)} × {formatMoney(valuation.unitPrice)} / {holding.unit} · {new Intl.DateTimeFormat('tr-TR',{dateStyle:'medium',timeStyle:'short'}).format(new Date(valuation.effectiveAt))} · {valuation.sourceLabel ?? 'Kaynak belirtilmedi'} {stale ? ' · Eski fiyat' : ''}</div> : <div className="budget-note">Henüz fiyat ve miktar kaydı yok.</div>}
          <details className="asset-history"><summary>Değerleme geçmişi · {valuations.filter(item => item.deleted_at === null && item.holdingId === holding.id).length} kayıt</summary>{valuations.filter(item => item.deleted_at === null && item.holdingId === holding.id).sort((a,b) => b.effectiveAt.localeCompare(a.effectiveAt)).map(item => <div className="asset-history-row" key={item.id}><span>{new Intl.DateTimeFormat('tr-TR',{dateStyle:'medium',timeStyle:'short'}).format(new Date(item.effectiveAt))}</span><b>{quantityLabel(item.quantityScaled, holding.unit)} × {formatMoney(item.unitPrice)}</b><small>{item.sourceLabel ?? 'Kaynak belirtilmedi'}</small></div>)}</details>
          <div className="asset-actions"><button className="secondary-button" onClick={() => beginUpdate(holding)}><RefreshCw size={14}/> Miktar / fiyat güncelle</button><button className="subtle-button" onClick={() => void onArchive(holding.id)}><Archive size={14}/> Arşivle</button></div>
          {updatingId === holding.id && <form className="entry-form" onSubmit={event => void update(holding,event)}>
            <h3>Yeni değerleme</h3>
            <div className="form-row"><label>Miktar ({holding.unit})<input inputMode="decimal" value={updateQuantity} onChange={event => setUpdateQuantity(event.target.value)} required/></label><label>Birim fiyat<input inputMode="decimal" value={updatePrice} onChange={event => setUpdatePrice(event.target.value)} required/></label></div>
            <div className="form-row"><label>Para birimi<select value={updateCurrency} onChange={event => setUpdateCurrency(event.target.value)}><option value="TRY">TRY</option><option value="USD">USD</option><option value="EUR">EUR</option></select></label><label>Geçerlilik tarihi<input type="datetime-local" value={updateDate} onChange={event => setUpdateDate(event.target.value)} required/></label></div>
            <label>Kaynak<input value={updateSource} onChange={event => setUpdateSource(event.target.value)} maxLength={100}/></label>
            <div className="form-actions"><button type="button" className="secondary-button" onClick={() => setUpdatingId('')}>Vazgeç</button><button className="primary-button" type="submit" disabled={busy}>Değerlemeyi kaydet</button></div>
          </form>}
        </article>
      })}
      </div>}
    <p className="budget-note">Fiyatlar otomatik alınmaz; senin girdiğin tarihli değerler kullanılır. Beş günden eski fiyatlar güncel portföyde eski olarak işaretlenir. Varlık alım/satım hareketleri henüz otomatik defterle eşleştirilmez; bu ekrandaki miktar ve değerleme mevcut hesap bakiyelerine ayrıca eklenir. Aynı varlığı hem hesap bakiyesinde hem burada tutarak çift saymamaya dikkat et.</p>
  </div>
}
