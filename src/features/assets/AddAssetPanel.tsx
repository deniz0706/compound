import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  ASSET_KIND_LABELS, calculateAssetValue, goldProductFor, parseAssetQuantity, parseUnitPriceInput, unitPriceToInput,
  type AssetHolding, type AssetKind, type AssetValuation
} from '../../domain/asset'
import { formatMoney, type CurrencyCode } from '../../domain/money'
import { convertMoney, type ExchangeRate } from '../../domain/exchange-rate'
import { findApplicableRate } from '../../domain/consolidated-net-worth'
import { newRecordMetadata } from '../../domain/record'
import { localDateTimeString } from '../../domain/date'
import {
  fetchInstrumentPriceHistory, fetchSupportedMarketPrices, marketPriceToUnitPrice, metalInstruments, searchMarketInstruments, supportedMarketCode,
  type MarketHistoryPoint, type MarketInstrument, type MarketPrice, type PriceHistoryRange
} from '../../infrastructure/market-price-provider'
import { AssetValueChart } from './AssetValueChart'

export interface LinkableAccount { id: string; label: string }

interface Props {
  accounts: LinkableAccount[]
  exchangeRates: ExchangeRate[]
  onSubmit: (holding: AssetHolding, valuation: AssetValuation) => Promise<void>
  onCancel: () => void
}

const KIND_ORDER: AssetKind[] = ['gold', 'silver', 'crypto', 'equity', 'fund', 'other']
const RANGE_LABELS: Record<PriceHistoryRange, string> = { '1w': '1 Hafta', '1m': '1 Ay', '1y': '1 Yıl' }

function isMarketKind(kind: AssetKind) { return kind === 'gold' || kind === 'silver' || kind === 'crypto' }

function formatUsd(value: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: value >= 1 ? 2 : 8 }).format(value)
}

export function AddAssetPanel({ accounts, exchangeRates, onSubmit, onCancel }: Props) {
  const [kind, setKind] = useState<AssetKind>('crypto')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<MarketInstrument[]>([])
  const [searching, setSearching] = useState(false)
  const [selected, setSelected] = useState<MarketInstrument | null>(null)
  const [livePrice, setLivePrice] = useState<MarketPrice | null>(null)
  const [loadingPrice, setLoadingPrice] = useState(false)
  const [history, setHistory] = useState<MarketHistoryPoint[]>([])
  const [historyRange, setHistoryRange] = useState<PriceHistoryRange>('1m')
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [manualName, setManualName] = useState('')
  const [manualCode, setManualCode] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [unitPriceInput, setUnitPriceInput] = useState('')
  const [priceEdited, setPriceEdited] = useState(false)
  const [currency, setCurrency] = useState<CurrencyCode>('USD')
  const [effectiveAt, setEffectiveAt] = useState(localDateTimeString())
  const [accountId, setAccountId] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const market = isMarketKind(kind)
  const catalogue = kind === 'gold' || kind === 'silver' ? metalInstruments(kind) : []

  const changeKind = (next: AssetKind) => {
    setKind(next)
    setQuery('')
    setResults([])
    setSelected(null)
    setLivePrice(null)
    setHistory([])
    setUnitPriceInput('')
    setPriceEdited(false)
    setMessage('')
    setCurrency(isMarketKind(next) ? 'USD' : 'TRY')
  }

  useEffect(() => {
    if (kind !== 'crypto' || query.trim().length < 2) { setResults([]); return }
    let cancelled = false
    const timer = window.setTimeout(async () => {
      setSearching(true)
      try {
        const found = await searchMarketInstruments(query)
        if (!cancelled) setResults(found.filter(item => item.kind === 'crypto'))
      } catch (error) {
        if (!cancelled) setMessage(error instanceof Error ? error.message : 'Arama yapılamadı.')
      } finally {
        if (!cancelled) setSearching(false)
      }
    }, 400)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [kind, query])

  useEffect(() => {
    if (!selected) { setHistory([]); return }
    let cancelled = false
    setLoadingHistory(true)
    fetchInstrumentPriceHistory(selected.code, historyRange)
      .then(points => { if (!cancelled) setHistory(points) })
      .catch(() => { if (!cancelled) setHistory([]) })
      .finally(() => { if (!cancelled) setLoadingHistory(false) })
    return () => { cancelled = true }
  }, [selected, historyRange])

  const pick = async (instrument: MarketInstrument) => {
    setSelected(instrument)
    setResults([])
    setMessage('')
    setUnitPriceInput('')
    setPriceEdited(false)
    setLivePrice(null)
    setEffectiveAt(localDateTimeString())
    setLoadingPrice(true)
    try {
      const code = supportedMarketCode(instrument.code)
      const prices = code ? await fetchSupportedMarketPrices([code]) : []
      const price = prices.find(item => item.instrumentCode === code)
      if (!price) throw new Error('Piyasa fiyatı alınamadı. Biraz sonra tekrar dene; otomatik fiyatlı varlıklar elle fiyatla kaydedilemez.')
      const stored = marketPriceToUnitPrice(price.price, price.currency)
      setLivePrice(price)
      setCurrency(price.currency)
      setUnitPriceInput(unitPriceToInput({ minorUnits: stored.minorUnits, currency: price.currency }, stored.extraDigits))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Piyasa fiyatı alınamadı.')
    } finally {
      setLoadingPrice(false)
    }
  }

  const totalPreview = useMemo(() => {
    try {
      const parsed = parseUnitPriceInput(unitPriceInput, currency)
      return calculateAssetValue(parseAssetQuantity(quantity), parsed.unitPrice, parsed.extraDigits)
    } catch { return null }
  }, [quantity, unitPriceInput, currency])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setMessage('')
    setBusy(true)
    try {
      if (market && !selected) throw new Error('Önce piyasadan bir varlık seç.')
      if (market && !livePrice) throw new Error('Kaydetmeden önce güncel piyasa fiyatının alınması gerekiyor.')
      const quantityScaled = parseAssetQuantity(quantity)
      const parsed = parseUnitPriceInput(unitPriceInput, currency)
      const time = new Date(effectiveAt)
      if (!Number.isFinite(time.getTime())) throw new Error('Geçerli bir tarih seç.')
      let name: string
      let code: string
      let unit: string
      let purity: string | null = null
      if (market && selected) {
        name = selected.name
        code = selected.code
        unit = selected.unit
        if (kind === 'gold') purity = goldProductFor(selected.code)?.purity ?? null
      } else {
        name = manualName.trim()
        code = (manualCode.trim() || name).slice(0, 80)
        unit = kind === 'equity' || kind === 'fund' ? 'pay' : 'adet'
      }
      const holding: AssetHolding = { ...newRecordMetadata(), name, kind, instrumentCode: code, unit, purity, note: note.trim() || null, accountId: accountId || null }
      const valuation: AssetValuation = {
        ...newRecordMetadata(), holdingId: holding.id, quantityScaled, unitPrice: parsed.unitPrice, unitPriceExtraDigits: parsed.extraDigits,
        effectiveAt: time.toISOString(), sourceLabel: livePrice && !priceEdited ? livePrice.source.slice(0, 100) : 'Manuel giriş'
      }
      await onSubmit(holding, valuation)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Varlık kaydedilemedi.')
    } finally {
      setBusy(false)
    }
  }

  const quantityHint = kind === 'gold' ? (selected?.unit === 'gram' ? 'Gram cinsinden miktar' : 'Adet olarak miktar') : kind === 'silver' ? 'Gram cinsinden miktar' : kind === 'crypto' ? 'Coin miktarı' : kind === 'other' ? 'Sahip olduğun miktar' : 'Pay/adet miktarı'
  const showFields = !market || selected !== null
  const goldProduct = selected && kind === 'gold' ? goldProductFor(selected.code) : null

  return <form className="entry-form asset-add" onSubmit={event => void submit(event)}>
    <div className="form-heading"><div><h3>Varlık ekle</h3><p>Önce türü seç. Altın, gümüş ve kripto fiyatı piyasadan gelir; hisse, fon ve diğerlerinde fiyatı sen girersin.</p></div></div>
    <div className="asset-pills" role="tablist" aria-label="Varlık türü">
      {KIND_ORDER.map(item => <button type="button" key={item} role="tab" aria-selected={kind === item} className={'asset-pill' + (kind === item ? ' active' : '')} onClick={() => changeKind(item)}>{ASSET_KIND_LABELS[item]}</button>)}
    </div>

    {(kind === 'gold' || kind === 'silver') && <div className="asset-picker">
      {catalogue.map(item => <button type="button" key={item.code} className={'asset-option' + (selected?.code === item.code ? ' active' : '')} onClick={() => void pick(item)}>
        <b>{item.name}</b><small>{item.unit === 'gram' ? 'gram başına fiyat' : 'adet başına fiyat'}</small>
      </button>)}
    </div>}

    {kind === 'crypto' && <div className="asset-search">
      <label>Kripto ara<input value={query} onChange={event => { setQuery(event.target.value); setSelected(null); setUnitPriceInput(''); setLivePrice(null) }} placeholder="Bitcoin, Ripple, Dogecoin…" autoComplete="off"/></label>
      {searching && <small>Piyasa aranıyor…</small>}
      {!selected && results.length > 0 && <div className="asset-picker">
        {results.map(item => <button type="button" key={item.code} className="asset-option" onClick={() => void pick(item)}>
          {item.image && <img src={item.image} alt="" width={28} height={28}/>}
          <span><b>{item.name}</b><small>{item.symbol}</small></span>
          <strong>{item.priceUsd !== null ? formatUsd(item.priceUsd) : ''}</strong>
        </button>)}
      </div>}
    </div>}

    {!market && <>
      <p className="budget-note">{kind === 'equity' || kind === 'fund' ? ASSET_KIND_LABELS[kind] + ' için otomatik fiyat kaynağı bağlı değil; birim fiyatı kendin girersin. Sonradan "Güncelle" ile yeni fiyat ekleyebilirsin.' : 'Bu tür için fiyatı kendin girersin.'}</p>
      <div className="form-row">
        <label>Varlık adı<input value={manualName} onChange={event => setManualName(event.target.value)} maxLength={100} required placeholder={kind === 'equity' ? 'Örn. Türk Hava Yolları' : kind === 'fund' ? 'Fonun adı' : 'Varlığın adı'}/></label>
        <label>Kod (isteğe bağlı)<input value={manualCode} onChange={event => setManualCode(event.target.value)} maxLength={80} placeholder={kind === 'fund' ? 'Örn. TTE' : 'Örn. THYAO'}/></label>
      </div>
    </>}

    {selected && <div className="asset-detail">
      <div className="asset-detail-head">
        <div><b>{selected.name}</b><small>{selected.symbol}{selected.change24hPercent !== null ? ' · 24 saat ' + (selected.change24hPercent > 0 ? '+' : '') + selected.change24hPercent.toFixed(2) + '%' : ''}</small></div>
        <div className="asset-live-quote"><strong>{loadingPrice ? 'Fiyat alınıyor…' : livePrice ? formatUsd(livePrice.price) : '—'}</strong>{livePrice && (() => { const rate = findApplicableRate(exchangeRates, livePrice.currency, 'TRY', new Date()); if (!rate) return <small>TRY karşılığı için kayıtlı kur yok</small>; try { const converted = Math.round(livePrice.price * 100); return <small>≈ {formatMoney(convertMoney({ minorUnits: converted, currency: livePrice.currency }, rate))} / birim</small> } catch { return null } })()}</div>
      </div>
      <div className="asset-pills small" role="tablist" aria-label="Grafik aralığı">
        {(Object.keys(RANGE_LABELS) as PriceHistoryRange[]).map(item => <button type="button" key={item} role="tab" aria-selected={historyRange === item} className={'asset-pill' + (historyRange === item ? ' active' : '')} onClick={() => setHistoryRange(item)}>{RANGE_LABELS[item]}</button>)}
      </div>
      {loadingHistory ? <small>Grafik yükleniyor…</small> : <AssetValueChart points={history.map(point => ({ timestamp: point.timestamp, value: point.price }))} ariaLabel={selected.name + ' fiyat grafiği'} formatValue={formatUsd}/>}
      {(kind === 'gold' || kind === 'silver') && <small>Altın ve gümüş sağlayıcısı yalnızca yaklaşık son 5 günü veriyor; 1 Ay ve 1 Yıl seçeneklerinde de aynı veri görünür.</small>}
      {goldProduct && goldProduct.code !== 'gold:gram:24k' && <small>Bu fiyat 24 ayar gram spot fiyatından türetilir ({goldProduct.grams} g × {goldProduct.fineness} saflık). Kuyumcu makası ve işçilik dahil değildir.</small>}
    </div>}

    {showFields && <>
      <div className="form-row">
        <label>Miktar<input inputMode="decimal" value={quantity} onChange={event => setQuantity(event.target.value)} placeholder="Örn. 10 veya 0,5" required/><small>{quantityHint}</small></label>
        {market ? <div className="asset-market-price-field"><span>Birim fiyat · {currency}</span><strong>{loadingPrice ? 'Piyasa fiyatı alınıyor…' : livePrice ? formatMoney({ minorUnits: Math.round(livePrice.price * 10 ** 8), currency: livePrice.currency }).replace(/(\.\d{2})\d+$/, '$1') : 'Fiyat alınamadı'}</strong><small>Otomatik piyasa fiyatı · elle değiştirilemez</small></div> : <label>Birim fiyat ({currency})<input inputMode="decimal" value={unitPriceInput} onChange={event => { setUnitPriceInput(event.target.value); setPriceEdited(true) }} placeholder="Örn. 2.500,00" required/></label>}
      </div>
      {!market && <label>Para birimi<select value={currency} onChange={event => setCurrency(event.target.value)}><option value="TRY">Türk lirası (₺)</option><option value="USD">ABD doları ($)</option><option value="EUR">Euro (€)</option></select></label>}
      <div className="budget-note"><b>Hesaplanan toplam</b><strong>{totalPreview ? formatMoney(totalPreview) : '—'}</strong><small>Miktar × birim fiyat</small>{market && livePrice && (() => { const rate = findApplicableRate(exchangeRates, livePrice.currency, 'TRY', new Date()); if (!rate || !totalPreview) return <small>TRY karşılığı için güncel {livePrice.currency}/TRY kuru bulunamadı.</small>; try { return <small>Yaklaşık {formatMoney(convertMoney(totalPreview, rate))}</small> } catch { return null } })()}</div>
      <div className="form-row">
        <label>Bu fiyat hangi tarihe ait?<input type="datetime-local" value={effectiveAt} onChange={event => setEffectiveAt(event.target.value)} required/></label>
        <label>Bağlı hesap (isteğe bağlı)<select value={accountId} onChange={event => setAccountId(event.target.value)}><option value="">Hesaba bağlama</option>{accounts.map(account => <option key={account.id} value={account.id}>{account.label}</option>)}</select></label>
      </div>
      {accountId && <small>Bağlantı yalnızca varlığın hangi hesapta durduğunu gösterir. Hesap bakiyesine varlığın değerini ayrıca ekleme; net değerde iki kez sayılır.</small>}
      <details><summary>İsteğe bağlı not</summary><label>Not<input value={note} onChange={event => setNote(event.target.value)} maxLength={500} placeholder="İsteğe bağlı"/></label></details>
    </>}

    {message && <p className="budget-note" role="status">{message}</p>}
    <div className="form-actions">
      <button type="button" className="secondary-button" onClick={onCancel}>Vazgeç</button>
      <button className="primary-button" type="submit" disabled={busy || loadingPrice || !showFields || (market && !livePrice)}>{busy ? 'Kaydediliyor…' : 'Varlığı ekle'}</button>
    </div>
  </form>
}
