import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Archive, Coins, Plus, RefreshCw, Wallet } from 'lucide-react'
import type { AssetHolding, AssetValuation, AssetKind } from '../../domain/asset'
import { calculateAssetValuationValue, parseAssetQuantity, ASSET_QUANTITY_SCALE } from '../../domain/asset'
import { formatMoney, parseMoneyInput, type CurrencyCode } from '../../domain/money'
import { newRecordMetadata } from '../../domain/record'
import { localDateTimeString } from '../../domain/date'

interface Props {
  holdings: AssetHolding[]
  valuations: AssetValuation[]
  onCreate: (holding: AssetHolding, valuation: AssetValuation) => Promise<void>
  onAddValuation: (valuation: AssetValuation) => Promise<void>
  onArchive: (id: string) => Promise<void>
  onRefreshPrices: () => Promise<number>
}

const goldPresets = [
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
  return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 6 }).format(scaled / ASSET_QUANTITY_SCALE) + ' ' + unit
}

function valuationFromTotal(holdingId: string, quantityInput: string, totalInput: string, currency: CurrencyCode, effectiveAt: string, source: string): AssetValuation {
  const quantityScaled = parseAssetQuantity(quantityInput)
  const total = parseMoneyInput(totalInput, currency)
  const unitPriceMinor = (BigInt(total.minorUnits) * BigInt(ASSET_QUANTITY_SCALE) + BigInt(quantityScaled) / 2n) / BigInt(quantityScaled)
  if (unitPriceMinor > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Birim değer güvenli sayı sınırını aşıyor.')
  return {
    ...newRecordMetadata(), holdingId, quantityScaled,
    unitPrice: { minorUnits: Number(unitPriceMinor), currency },
    effectiveAt: new Date(effectiveAt).toISOString(),
    sourceLabel: source.trim() || null
  }
}

function unitFor(kind: AssetKind, presetCode: string, instrumentCode = '') {
  if (kind === 'other' && ['XAG:GRAM', 'SILVER:GRAM'].includes(instrumentCode.trim().toUpperCase())) return 'gram'
  if (kind === 'gold') return goldPresets.find(item => item.code === presetCode)?.unit ?? 'adet'
  if (kind === 'crypto') return 'coin'
  if (kind === 'equity' || kind === 'fund') return 'pay'
  return 'adet'
}

export function AssetsPanel({ holdings, valuations, onCreate, onAddValuation, onArchive, onRefreshPrices }: Props) {
  const [showCreate, setShowCreate] = useState(false)
  const [kind, setKind] = useState<AssetKind>('equity')
  const [preset, setPreset] = useState(goldPresets[0].code)
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [totalValue, setTotalValue] = useState('')
  const [currency, setCurrency] = useState<CurrencyCode>('TRY')
  const [effectiveAt, setEffectiveAt] = useState(localDateTimeString())
  const [source, setSource] = useState('')
  const [note, setNote] = useState('')
  const [updatingId, setUpdatingId] = useState('')
  const [updateQuantity, setUpdateQuantity] = useState('')
  const [updateTotal, setUpdateTotal] = useState('')
  const [updateCurrency, setUpdateCurrency] = useState<CurrencyCode>('TRY')
  const [updateDate, setUpdateDate] = useState(localDateTimeString())
  const [updateSource, setUpdateSource] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [refreshingPrices, setRefreshingPrices] = useState(false)
  const autoRefreshStarted = useRef(false)

  const active = holdings.filter(item => item.deleted_at === null)
  const latestRows = useMemo(() => active.map(holding => ({ holding, valuation: latestFor(holding, valuations) })), [active, valuations])
  const totalTry = latestRows.reduce((sum, row) => {
    if (!row.valuation || row.valuation.unitPrice.currency !== 'TRY') return sum
    return sum + calculateAssetValuationValue(row.valuation).minorUnits
  }, 0)
  const goldCount = active.filter(item => item.kind === 'gold').length

  const refreshPrices = async () => {
    setRefreshingPrices(true); setMessage('')
    try { const count = await onRefreshPrices(); setMessage(count + ' varlığın fiyatı güncellendi. Eski değerlemeler geçmişte korundu.') }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Piyasa fiyatları alınamadı.') }
    finally { setRefreshingPrices(false) }
  }

  useEffect(() => {
    if (autoRefreshStarted.current) return
    if (!holdings.some(item => item.deleted_at === null && ['BTC', 'BITCOIN', 'ETH', 'ETHEREUM', 'SOL', 'SOLANA', 'GOLD:GRAM:24K', 'XAU:GRAM', 'XAG:GRAM', 'SILVER:GRAM'].includes(item.instrumentCode.trim().toUpperCase()))) return
    autoRefreshStarted.current = true
    void refreshPrices()
  }, [])

  const applyKind = (next: AssetKind) => {
    setKind(next)
    setName('')
    setCode('')
    if (next === 'gold') {
      const presetItem = goldPresets.find(item => item.code === preset) ?? goldPresets[0]
      setName(presetItem.label)
      setCode(presetItem.code)
    }
  }
  const applyGoldPreset = (next: string) => {
    setPreset(next)
    const item = goldPresets.find(entry => entry.code === next)
    if (item) { setName(item.label); setCode(item.code) }
  }

  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setMessage(''); setBusy(true)
    try {
      const selectedGold = goldPresets.find(item => item.code === preset)
      const holdingMeta = newRecordMetadata()
      const holding: AssetHolding = {
        ...holdingMeta, name: name.trim(), kind,
        instrumentCode: (kind === 'gold' ? selectedGold?.code ?? preset : code.trim() || name.trim()).slice(0, 80),
        unit: unitFor(kind, preset, code),
        purity: kind === 'gold' ? selectedGold?.purity ?? null : null,
        note: note.trim() || null
      }
      const valuation = valuationFromTotal(holding.id, quantity, totalValue, currency, effectiveAt, source)
      await onCreate(holding, valuation)
      setShowCreate(false); setQuantity('1'); setTotalValue(''); setNote('')
      setMessage('Varlık eklendi. Girdiğin toplam değer portföyüne yansıtıldı.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Varlık kaydedilemedi.') }
    finally { setBusy(false) }
  }

  const beginUpdate = (holding: AssetHolding) => {
    const latest = latestFor(holding, valuations)
    setUpdatingId(holding.id)
    setUpdateQuantity(latest ? String(latest.quantityScaled / ASSET_QUANTITY_SCALE).replace('.', ',') : '1')
    setUpdateTotal(latest ? String(calculateAssetValuationValue(latest).minorUnits / (10 ** (latest.unitPrice.currency === 'JPY' ? 0 : 2))).replace('.', ',') : '')
    setUpdateCurrency(latest?.unitPrice.currency ?? 'TRY')
    setUpdateDate(localDateTimeString())
    setUpdateSource('')
  }

  const update = async (holding: AssetHolding, event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setMessage(''); setBusy(true)
    try {
      const valuation = valuationFromTotal(holding.id, updateQuantity, updateTotal, updateCurrency, updateDate, updateSource)
      await onAddValuation(valuation)
      setUpdatingId(''); setMessage('Yeni toplam değer kaydedildi; önceki değerleme geçmişte korundu.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Değerleme kaydedilemedi.') }
    finally { setBusy(false) }
  }

  return <div className="assets-page">
    <div className="section-heading section-heading-top">
      <div><h2>Varlıklarım</h2><p>Neye sahip olduğunu ve bugün yaklaşık kaç para ettiğini tek yerden takip et.</p></div>
      <div className="asset-actions"><button className="secondary-button" onClick={() => void refreshPrices()} disabled={refreshingPrices}><RefreshCw size={15}/> {refreshingPrices ? 'Fiyatlar alınıyor…' : 'Fiyatları güncelle'}</button><button className="primary-button" onClick={() => setShowCreate(value => !value)}><Plus size={16}/> Varlık ekle</button></div>
    </div>
    <div className="stat-grid">
      <article className="stat-card"><div className="stat-icon income"><Wallet size={18}/></div><span>Takip edilen varlık</span><strong>{active.length}</strong><small>Altın, hisse, fon ve diğerleri</small></article>
      <article className="stat-card"><div className="stat-icon"><Coins size={18}/></div><span>TRY olarak bilinen toplam</span><strong>{formatMoney({minorUnits:totalTry,currency:'TRY'})}</strong><small>{goldCount} altın kaydı · dövizli değerler ayrıca gösterilir</small></article>
    </div>

    {showCreate && <form className="entry-form" onSubmit={event => void create(event)}>
      <div className="form-heading"><div><h3>Yeni varlık ekle</h3><p>Birim fiyat hesaplamak zorunda değilsin. Sahip olduğun miktarı ve toplam güncel değerini gir.</p></div></div>
      <label>Ne tür bir varlık?<select value={kind} onChange={event => applyKind(event.target.value as AssetKind)}><option value="equity">Hisse senedi</option><option value="fund">Fon</option><option value="crypto">Kripto varlık</option><option value="gold">Altın</option><option value="other">Diğer</option></select></label>
      {kind === 'gold' ? <label>Altın türü<select value={preset} onChange={event => applyGoldPreset(event.target.value)}>{goldPresets.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}</select></label> : <div className="form-row"><label>Varlık adı<input value={name} onChange={event => setName(event.target.value)} placeholder={kind === 'equity' ? 'Örn. Türk Hava Yolları' : kind === 'fund' ? 'Örn. yatırım fonunun adı' : kind === 'crypto' ? 'Örn. Bitcoin' : 'Varlığın adı'} required maxLength={100}/></label><label>Kod (isteğe bağlı)<input value={code} onChange={event => setCode(event.target.value)} placeholder={kind === "other" ? "Örn. XAG:GRAM (gümüş)" : "Örn. THYAO, TTE, BTC"} maxLength={80}/></label></div>}
      <div className="form-row"><label>Miktar<input inputMode="decimal" value={quantity} onChange={event => setQuantity(event.target.value)} placeholder="Örn. 10 veya 0,5" required/><small>{kind === 'gold' ? (unitFor(kind,preset) === 'gram' ? 'Gram cinsinden miktar' : 'Adet olarak miktar') : kind === 'crypto' ? 'Coin miktarı' : kind === 'equity' || kind === 'fund' ? 'Pay/adet miktarı' : 'Sahip olduğun miktar'}</small></label><label>Hepsinin toplam güncel değeri<input inputMode="decimal" value={totalValue} onChange={event => setTotalValue(event.target.value)} placeholder="Örn. 25.000" required/></label></div>
      <div className="form-row"><label>Değer hangi para biriminde?<select value={currency} onChange={event => setCurrency(event.target.value)}><option value="TRY">Türk lirası (₺)</option><option value="USD">ABD doları ($)</option><option value="EUR">Euro (€)</option></select></label><label>Bu değer hangi tarihe ait?<input type="datetime-local" value={effectiveAt} onChange={event => setEffectiveAt(event.target.value)} required/></label></div>
      <details><summary>İsteğe bağlı ayrıntılar</summary><label>Değer kaynağı<input value={source} onChange={event => setSource(event.target.value)} maxLength={100} placeholder="Örn. banka uygulaması, borsa, kuyumcu"/></label><label>Not<input value={note} onChange={event => setNote(event.target.value)} maxLength={500} placeholder="İsteğe bağlı"/></label></details>
      <div className="form-actions"><button type="button" className="secondary-button" onClick={() => setShowCreate(false)}>Vazgeç</button><button className="primary-button" type="submit" disabled={busy}>{busy ? 'Kaydediliyor…' : 'Varlığı ekle'}</button></div>
    </form>}

    {message && <p className="budget-note" role="status">{message}</p>}
    <div className="section-heading"><div><h2>Portföyüm</h2><p>Her varlığın toplam bugünkü değerini gör; değiştikçe güncelle.</p></div></div>
    {latestRows.length === 0 ? <div className="empty-state"><div className="empty-icon"><Wallet size={21}/></div><b>Henüz varlık eklememişsin</b><span>Örneğin sahip olduğun 5 hisseyi ve bu hisselerin toplam piyasa değerini girebilirsin.</span></div> :
      <div className="assets-list">{latestRows.map(({holding,valuation}) => {
        const stale = valuation ? Date.now() - Date.parse(valuation.effectiveAt) > 5 * 24 * 60 * 60 * 1000 : true
        const value = valuation ? calculateAssetValuationValue(valuation) : null
        const kindLabel = holding.kind === 'gold' ? 'Altın' : holding.kind === 'equity' ? 'Hisse' : holding.kind === 'fund' ? 'Fon' : holding.kind === 'crypto' ? 'Kripto' : 'Diğer'
        return <article className="panel-card asset-card" key={holding.id}>
          <div className="panel-title"><div><h3>{holding.name}</h3><p>{kindLabel}{holding.kind !== 'gold' && holding.instrumentCode !== holding.name ? ' · ' + holding.instrumentCode : ''}</p></div><strong>{value ? formatMoney(value) : 'Değer girilmemiş'}</strong></div>
          {valuation ? <div className="budget-note">{quantityLabel(valuation.quantityScaled,holding.unit)} · {new Intl.DateTimeFormat('tr-TR',{dateStyle:'medium'}).format(new Date(valuation.effectiveAt))}{stale ? ' · Eski değer' : ''}</div> : <div className="budget-note">Henüz değer kaydı yok.</div>}
          <details className="asset-history"><summary>Değer geçmişi · {valuations.filter(item => item.deleted_at === null && item.holdingId === holding.id).length} kayıt</summary>{valuations.filter(item => item.deleted_at === null && item.holdingId === holding.id).sort((a,b) => b.effectiveAt.localeCompare(a.effectiveAt)).map(item => <div className="asset-history-row" key={item.id}><span>{new Intl.DateTimeFormat('tr-TR',{dateStyle:'medium'}).format(new Date(item.effectiveAt))}</span><b>{formatMoney(calculateAssetValuationValue(item))}</b><small>{quantityLabel(item.quantityScaled,holding.unit)}</small></div>)}</details>
          <div className="asset-actions"><button className="secondary-button" onClick={() => beginUpdate(holding)}><RefreshCw size={14}/> Toplam değeri güncelle</button><button className="subtle-button" onClick={() => void onArchive(holding.id)}><Archive size={14}/> Arşivle</button></div>
          {updatingId === holding.id && <form className="entry-form" onSubmit={event => void update(holding,event)}>
            <h3>Varlığın güncel değeri</h3>
            <p>Yeni miktarı ve hepsinin toplam değerini gir. Eski kayıt silinmez.</p>
            <div className="form-row"><label>Miktar<input inputMode="decimal" value={updateQuantity} onChange={event => setUpdateQuantity(event.target.value)} required/></label><label>Hepsinin toplam değeri<input inputMode="decimal" value={updateTotal} onChange={event => setUpdateTotal(event.target.value)} required/></label></div>
            <div className="form-row"><label>Para birimi<select value={updateCurrency} onChange={event => setUpdateCurrency(event.target.value)}><option value="TRY">TRY</option><option value="USD">USD</option><option value="EUR">EUR</option></select></label><label>Tarih<input type="datetime-local" value={updateDate} onChange={event => setUpdateDate(event.target.value)} required/></label></div>
            <details><summary>Kaynak (isteğe bağlı)</summary><input value={updateSource} onChange={event => setUpdateSource(event.target.value)} maxLength={100} placeholder="Değerin kaynağı"/></details>
            <div className="form-actions"><button type="button" className="secondary-button" onClick={() => setUpdatingId('')}>Vazgeç</button><button className="primary-button" type="submit" disabled={busy}>Güncelle</button></div>
          </form>}
        </article>
      })}</div>}
    <p className="budget-note">Otomatik fiyatlar şu an BTC, ETH, SOL, 24 ayar gram altın ve gram gümüş için kullanılabilir. Hisse, fon, ziynet altını ve diğer varlıklar manuel değerlenir. Spot fiyatlar alış-satış makası ve kuyumcu/borsa primlerini içermez; fiyatın kaynağı ve gözlem zamanı geçmişte saklanır. Bu bölüm yatırım hesabı değildir; aynı parayı hem hesap bakiyesinde hem varlık olarak kaydetmek toplam servetini iki kez sayabilir.</p>
  </div>
}
