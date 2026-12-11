import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Archive, Coins, Plus, RefreshCw, Wallet } from 'lucide-react'
import type { AssetHolding, AssetValuation, AssetKind } from '../../domain/asset'
import { calculateAssetValuationValue, calculateAssetValue, parseAssetQuantity, ASSET_QUANTITY_SCALE } from '../../domain/asset'
import { formatMoney, parseMoneyInput, type CurrencyCode, type Money } from '../../domain/money'
import { convertMoney, type ExchangeRate } from '../../domain/exchange-rate'
import { supportedMarketCode, type MarketPrice, type CryptoMarketInstrument, type MarketHistoryPoint } from '../../infrastructure/market-price-provider'
import { newRecordMetadata } from '../../domain/record'
import { localDateTimeString } from '../../domain/date'

interface Props {
  holdings: AssetHolding[]
  valuations: AssetValuation[]
  exchangeRates: ExchangeRate[]
  onCreate: (holding: AssetHolding, valuation: AssetValuation) => Promise<void>
  onAddValuation: (valuation: AssetValuation) => Promise<void>
  onArchive: (id: string) => Promise<void>
  onRefreshPrices: () => Promise<number>
  onFetchMarketPrice: (instrumentCode: string) => Promise<MarketPrice | null>
  onSearchCrypto: (query: string) => Promise<CryptoMarketInstrument[]>
  onFetchCryptoHistory: (instrumentId: string) => Promise<MarketHistoryPoint[]>
  onFetchMetalHistory: (symbol: 'xau' | 'silver') => Promise<MarketHistoryPoint[]>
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

function localDateTimeValue(iso: string) {
  const date = new Date(iso)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function quantityLabel(scaled: number, unit: string) {
  return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 6 }).format(scaled / ASSET_QUANTITY_SCALE) + ' ' + unit
}

function valuationFromUnitPrice(holdingId: string, quantityInput: string, unitPriceInput: string, currency: CurrencyCode, effectiveAt: string, source: string): AssetValuation {
  const quantityScaled = parseAssetQuantity(quantityInput)
  const unitPrice = parseMoneyInput(unitPriceInput, currency)
  return { ...newRecordMetadata(), holdingId, quantityScaled, unitPrice, effectiveAt: new Date(effectiveAt).toISOString(), sourceLabel: source.trim() || null }
}

function totalPreview(quantityInput: string, unitPriceInput: string, currency: CurrencyCode): Money | null {
  try {
    const quantityScaled = parseAssetQuantity(quantityInput)
    const unitPrice = parseMoneyInput(unitPriceInput, currency)
    return calculateAssetValue(quantityScaled, unitPrice)
  } catch { return null }
}

function unitFor(kind: AssetKind, presetCode: string, instrumentCode = '') {
  if (kind === 'other' && ['XAG:GRAM', 'SILVER:GRAM', 'SILVER', 'GÜMÜŞ', 'GUMUS', 'GRAM GÜMÜŞ', 'GRAM GUMUS'].includes((instrumentCode || presetCode).trim().toUpperCase())) return 'gram'
  if (kind === 'gold') return goldPresets.find(item => item.code === presetCode)?.unit ?? 'adet'
  if (kind === 'crypto') return 'coin'
  if (kind === 'equity' || kind === 'fund') return 'pay'
  return 'adet'
}

export function AssetsPanel({ holdings, valuations, exchangeRates, onCreate, onAddValuation, onArchive, onRefreshPrices, onFetchMarketPrice, onSearchCrypto, onFetchCryptoHistory, onFetchMetalHistory }: Props) {
  const [showCreate, setShowCreate] = useState(false)
  const [kind, setKind] = useState<AssetKind>('equity')
  const [preset, setPreset] = useState(goldPresets[0].code)
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [unitPriceInput, setUnitPriceInput] = useState('')
  const [priceSource, setPriceSource] = useState('')
  const [fetchingEntryPrice, setFetchingEntryPrice] = useState(false)
  const [cryptoQuery, setCryptoQuery] = useState('')
  const [cryptoResults, setCryptoResults] = useState<CryptoMarketInstrument[]>([])
  const [selectedCrypto, setSelectedCrypto] = useState<CryptoMarketInstrument | null>(null)
  const [cryptoHistory, setCryptoHistory] = useState<MarketHistoryPoint[]>([])
  const [cryptoSearching, setCryptoSearching] = useState(false)
  const [metalHistory, setMetalHistory] = useState<MarketHistoryPoint[]>([])
  const [fetchingMetal, setFetchingMetal] = useState(false)
  const [currency, setCurrency] = useState<CurrencyCode>('TRY')
  const [effectiveAt, setEffectiveAt] = useState(localDateTimeString())
  const [source, setSource] = useState('')
  const [note, setNote] = useState('')
  const [updatingId, setUpdatingId] = useState('')
  const [updateQuantity, setUpdateQuantity] = useState('')
  const [updateUnitPrice, setUpdateUnitPrice] = useState('')
  const [updatePriceSource, setUpdatePriceSource] = useState('')
  const [fetchingUpdatePrice, setFetchingUpdatePrice] = useState(false)
  const [updateCurrency, setUpdateCurrency] = useState<CurrencyCode>('TRY')
  const [updateDate, setUpdateDate] = useState(localDateTimeString())
  const [updateSource, setUpdateSource] = useState('')
  const createTotalPreview = totalPreview(quantity, unitPriceInput, currency)
  const updateTotalPreview = totalPreview(updateQuantity, updateUnitPrice, updateCurrency)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [refreshingPrices, setRefreshingPrices] = useState(false)
  const autoRefreshStarted = useRef(false)

  const active = holdings.filter(item => item.deleted_at === null)
  const latestRows = useMemo(() => active.map(holding => ({ holding, valuation: latestFor(holding, valuations) })), [active, valuations])
  const latestUsdTry = [...exchangeRates].filter(rate => rate.deleted_at === null && ((rate.baseCurrency === 'USD' && rate.quoteCurrency === 'TRY') || (rate.baseCurrency === 'TRY' && rate.quoteCurrency === 'USD'))).sort((a,b) => b.effectiveAt.localeCompare(a.effectiveAt))[0]
  const portfolioTotals = latestRows.reduce((totals, row) => {
    if (!row.valuation) return totals
    const value = calculateAssetValuationValue(row.valuation)
    if (value.currency === 'TRY') {
      totals.tryMinor += value.minorUnits
      if (latestUsdTry) { try { totals.usdMinor += convertMoney(value, latestUsdTry).minorUnits } catch { /* keep native subtotal */ } }
    } else if (value.currency === 'USD') {
      totals.usdMinor += value.minorUnits
      if (latestUsdTry) { try { totals.tryMinor += convertMoney(value, latestUsdTry).minorUnits } catch { /* keep native subtotal */ } }
    }
    return totals
  }, { tryMinor: 0, usdMinor: 0 })

  const refreshPrices = async () => {
    setRefreshingPrices(true); setMessage('')
    try {
      const count = await onRefreshPrices()
      setMessage(count + ' varlığın fiyatı güncellendi. Değişmeyen fiyatlar için gereksiz geçmiş kaydı oluşturulmadı.')
      try { localStorage.setItem('compound.assets.lastMarketRefreshAt', String(Date.now())) } catch { /* storage may be unavailable */ }
      return true
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Piyasa fiyatları alınamadı.')
      return false
    } finally { setRefreshingPrices(false) }
  }

  useEffect(() => {
    if (autoRefreshStarted.current) return
    if (!holdings.some(item => item.deleted_at === null && supportedMarketCode(item.instrumentCode))) return
    autoRefreshStarted.current = true
    const refreshIfDue = () => {
      let lastRefresh = 0
      try { lastRefresh = Number(localStorage.getItem('compound.assets.lastMarketRefreshAt') || 0) } catch { /* refresh on next visit */ }
      if (!Number.isFinite(lastRefresh) || Date.now() - lastRefresh >= 24 * 60 * 60 * 1000) void refreshPrices()
    }
    refreshIfDue()
    const interval = window.setInterval(refreshIfDue, 60 * 60 * 1000)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    if (kind !== 'crypto' || cryptoQuery.trim().length < 2) { setCryptoResults([]); return }
    let cancelled = false
    const timer = window.setTimeout(async () => { setCryptoSearching(true); try { const results = await onSearchCrypto(cryptoQuery); if (!cancelled) setCryptoResults(results) } catch (error) { if (!cancelled) setMessage(error instanceof Error ? error.message : 'Kripto araması yapılamadı.') } finally { if (!cancelled) setCryptoSearching(false) } }, 350)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [cryptoQuery, kind, onSearchCrypto])
  const loadMetalHistory = async (symbol: 'xau' | 'silver') => { setFetchingMetal(true); try { setMetalHistory(await onFetchMetalHistory(symbol)) } catch { setMetalHistory([]) } finally { setFetchingMetal(false) } }
  const loadGoldHistory = async () => loadMetalHistory('xau')
  const chooseSilver = async () => { setName('Gram gümüş'); setCode('XAG:GRAM'); setUnitPriceInput(''); setCurrency('USD'); setPriceSource(''); setSource(''); void fetchEntryPrice('XAG:GRAM','create'); void loadMetalHistory('silver') }
  const chooseCrypto = async (coin: CryptoMarketInstrument) => {
    setSelectedCrypto(coin); setName(coin.name); setCode('CG:' + coin.id); setCurrency('USD')
    setCryptoResults([]); setCryptoQuery(coin.name)
    await Promise.all([fetchEntryPrice('CG:' + coin.id, 'create'), (async () => { try { setCryptoHistory(await onFetchCryptoHistory(coin.id)) } catch { setCryptoHistory([]) } })()])
  }
  const applyKind = (next: AssetKind) => {
    setKind(next)
    setName('')
    setCode('')
    setSelectedCrypto(null); setCryptoQuery(''); setCryptoHistory([]); setCryptoResults([])
    setUnitPriceInput(''); setPriceSource(''); setSource('')
    if (next === 'gold') {
      setCurrency('USD')
      const presetItem = goldPresets.find(item => item.code === preset) ?? goldPresets[0]
      setName(presetItem.label)
      setCode(presetItem.code)
      if (presetItem.code === 'gold:gram:24k') { void fetchEntryPrice(presetItem.code, 'create'); void loadGoldHistory() }
    }
  }
  const applyGoldPreset = (next: string) => {
    setPreset(next)
    const item = goldPresets.find(entry => entry.code === next)
    if (item) { setName(item.label); setCode(item.code); setUnitPriceInput(''); setPriceSource(''); setSource(''); setCurrency('USD'); setMetalHistory([]); if (next === 'gold:gram:24k') { void fetchEntryPrice(next, 'create'); void loadGoldHistory() } else setMessage('Bu ziynet altını türü için doğrulanmış otomatik alış fiyatı yok; manuel değerleme kullan.') }
  }

  const fetchEntryPrice = async (instrumentCode: string, target: 'create' | 'update') => {
    const supported = supportedMarketCode(instrumentCode)
    if (!supported) { setMessage('Bu varlık için otomatik fiyat kaynağı henüz yok. Birim fiyatı elle girebilirsin.'); return }
    const setFetching = target === 'create' ? setFetchingEntryPrice : setFetchingUpdatePrice
    setFetching(true); setMessage('')
    try {
      const price = await onFetchMarketPrice(supported)
      if (!price) throw new Error('Bu varlık için güncel fiyat bulunamadı.')
      const formatted = new Intl.NumberFormat('tr-TR', { useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 6 }).format(price.price)
      if (target === 'create') { setUnitPriceInput(formatted); setCurrency(price.currency); setPriceSource(price.source); setSource(price.source); setEffectiveAt(localDateTimeValue(price.observedAt)) }
      else { setUpdateUnitPrice(formatted); setUpdateCurrency(price.currency); setUpdatePriceSource(price.source); setUpdateSource(price.source); setUpdateDate(localDateTimeValue(price.observedAt)) }
      setMessage('Birim fiyat güncellendi · ' + price.source + ' · ' + new Date(price.observedAt).toLocaleString('tr-TR'))
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Piyasa fiyatı alınamadı.') }
    finally { setFetching(false) }
  }

  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setMessage(''); setBusy(true)
    if (kind === 'crypto' && !selectedCrypto) { setBusy(false); setMessage('Önce piyasa listesinden bir kripto varlık seç.'); return }
    try {
      const selectedGold = goldPresets.find(item => item.code === preset)
      const holdingMeta = newRecordMetadata()
      const holding: AssetHolding = {
        ...holdingMeta, name: name.trim(), kind,
        instrumentCode: (kind === 'gold' ? selectedGold?.code ?? preset : code.trim() || name.trim()).slice(0, 80),
        unit: unitFor(kind, preset, code.trim() || name.trim()),
        purity: kind === 'gold' ? selectedGold?.purity ?? null : null,
        note: note.trim() || null
      }
      const valuation = valuationFromUnitPrice(holding.id, quantity, unitPriceInput, currency, effectiveAt, source || priceSource)
      await onCreate(holding, valuation)
      setShowCreate(false); setQuantity('1'); setUnitPriceInput(''); setPriceSource(''); setNote('')
      setMessage('Varlık eklendi. Girdiğin toplam değer portföyüne yansıtıldı.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Varlık kaydedilemedi.') }
    finally { setBusy(false) }
  }

  const beginUpdate = (holding: AssetHolding) => {
    const latest = latestFor(holding, valuations)
    setUpdatingId(holding.id)
    setUpdateQuantity(latest ? String(latest.quantityScaled / ASSET_QUANTITY_SCALE).replace('.', ',') : '1')
    setUpdateUnitPrice(latest ? String(latest.unitPrice.minorUnits / (10 ** (latest.unitPrice.currency === 'JPY' ? 0 : 2))).replace('.', ',') : '')
    setUpdateCurrency(latest?.unitPrice.currency ?? 'TRY')
    setUpdateDate(localDateTimeString())
    setUpdateSource('')
    setUpdatePriceSource(latest?.sourceLabel ?? '')
    if (holding.kind === 'gold' && holding.instrumentCode.toUpperCase() === 'GOLD:GRAM:24K') void fetchEntryPrice(holding.instrumentCode, 'update')
  }

  const update = async (holding: AssetHolding, event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setMessage(''); setBusy(true)
    try {
      const valuation = valuationFromUnitPrice(holding.id, updateQuantity, updateUnitPrice, updateCurrency, updateDate, updateSource || updatePriceSource)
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
      <article className="stat-card"><div className="stat-icon"><Coins size={18}/></div><span>Portföy toplamı · TRY</span><strong>{formatMoney({minorUnits:portfolioTotals.tryMinor,currency:'TRY'})}</strong><small>{latestUsdTry ? 'Kayıtlı kur · ' + new Date(latestUsdTry.effectiveAt).toLocaleDateString('tr-TR') : 'USD dönüşümü için kayıtlı kur yok'}</small></article><article className="stat-card"><div className="stat-icon"><Coins size={18}/></div><span>Portföy toplamı · USD</span><strong>{formatMoney({minorUnits:portfolioTotals.usdMinor,currency:'USD'})}</strong><small>{latestUsdTry ? 'Kayıtlı kur · ' + new Date(latestUsdTry.effectiveAt).toLocaleDateString('tr-TR') : 'TRY dönüşümü için kayıtlı kur yok'}</small></article>
    </div>

    {showCreate && <form className="entry-form" onSubmit={event => void create(event)}>
      <div className="form-heading"><div><h3>Yeni varlık ekle</h3><p>Miktarı ve birim fiyatı gir. Toplam portföy değeri otomatik hesaplanır; desteklenen varlıklarda piyasa fiyatını tek dokunuşla alabilirsin.</p></div></div>
      <label>Ne tür bir varlık?<select value={kind} onChange={event => applyKind(event.target.value as AssetKind)}><option value="equity">Hisse senedi</option><option value="fund">Fon</option><option value="crypto">Kripto varlık</option><option value="gold">Altın</option><option value="other">Diğer</option></select></label>
      {kind === 'gold' ? <div className="metal-market-picker"><label>Altın türü<select value={preset} onChange={event => applyGoldPreset(event.target.value)}>{goldPresets.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}</select></label>{preset === 'gold:gram:24k' && <div className="crypto-selected"><b>24 ayar gram altın · USD</b>{metalHistory.length > 1 ? <div className="crypto-sparkline"><svg viewBox="0 0 320 88" role="img" aria-label="Son 5 günlük gram altın USD fiyat grafiği" preserveAspectRatio="none"><polyline fill="none" stroke="currentColor" strokeWidth="2.5" points={metalHistory.map((point,index) => { const min=Math.min(...metalHistory.map(p=>p.price)), max=Math.max(...metalHistory.map(p=>p.price)), x=index/(metalHistory.length-1)*316+2, y=82-(max===min?0.5:(point.price-min)/(max-min))*76; return x.toFixed(1)+','+y.toFixed(1) }).join(' ')}/></svg><small>Son 5 günlük işlem verisi · USD/gram</small></div> : <small>{fetchingMetal ? 'Altın grafiği yükleniyor…' : 'Geçmiş grafik henüz yüklenmedi.'}</small>}</div>}</div> : kind === 'crypto' ? <div className="crypto-market-picker"><label>Kripto para ara<input value={cryptoQuery} onChange={event => { setCryptoQuery(event.target.value); setSelectedCrypto(null); setCode(''); setUnitPriceInput('') }} placeholder="Bitcoin, Ethereum, Solana…" autoComplete="off" required/></label>{cryptoSearching && <small>Piyasa aranıyor…</small>}{cryptoResults.length > 0 && <div className="crypto-market-results">{cryptoResults.map(coin => <button type="button" key={coin.id} className="crypto-market-result" onClick={() => void chooseCrypto(coin)}>{coin.image && <img src={coin.image} alt=""/>}<span><b>{coin.name}</b><small>{coin.symbol} · {coin.id}</small></span><strong>{new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:8}).format(coin.currentPriceUsd)}</strong></button>)}</div>}{selectedCrypto && <div className="crypto-selected"><b>{selectedCrypto.name} ({selectedCrypto.symbol})</b><span>24 saat: {selectedCrypto.change24hPercent === null ? '—' : (selectedCrypto.change24hPercent > 0 ? '+' : '') + selectedCrypto.change24hPercent.toFixed(2) + '%'}</span>{cryptoHistory.length > 1 && <div className="crypto-sparkline"><svg viewBox="0 0 320 88" role="img" aria-label="Son 7 günlük USD fiyat grafiği" preserveAspectRatio="none"><polyline fill="none" stroke="currentColor" strokeWidth="2.5" points={cryptoHistory.map((point,index) => { const min=Math.min(...cryptoHistory.map(p=>p.price)), max=Math.max(...cryptoHistory.map(p=>p.price)), x=index/(cryptoHistory.length-1)*316+2, y=82-(max===min?0.5:(point.price-min)/(max-min))*76; return x.toFixed(1)+','+y.toFixed(1) }).join(' ')}/></svg><small>Son 7 gün · USD</small></div>}</div>}</div> : <div className="form-row"><label>Varlık adı<input value={name} onChange={event => setName(event.target.value)} placeholder={kind === 'equity' ? 'Örn. Türk Hava Yolları' : kind === 'fund' ? 'Örn. yatırım fonunun adı' : 'Varlığın adı'} required maxLength={100}/></label><label>Kod (isteğe bağlı)<input value={code} onChange={event => setCode(event.target.value)} placeholder={kind === "other" ? "Örn. XAG:GRAM (gümüş)" : "Örn. THYAO, TTE"} maxLength={80}/></label></div>}
      {kind === 'other' && <div className="metal-market-picker"><button type="button" className="secondary-button" onClick={() => void chooseSilver()}>Piyasadan gram gümüş seç</button>{code.toUpperCase() === 'XAG:GRAM' && <div className="crypto-selected"><b>Gram gümüş · USD</b>{metalHistory.length > 1 ? <div className="crypto-sparkline"><svg viewBox="0 0 320 88" role="img" aria-label="Son 5 günlük gram gümüş USD fiyat grafiği" preserveAspectRatio="none"><polyline fill="none" stroke="currentColor" strokeWidth="2.5" points={metalHistory.map((point,index) => { const min=Math.min(...metalHistory.map(p=>p.price)), max=Math.max(...metalHistory.map(p=>p.price)), x=index/(metalHistory.length-1)*316+2, y=82-(max===min?0.5:(point.price-min)/(max-min))*76; return x.toFixed(1)+','+y.toFixed(1) }).join(' ')}/></svg><small>Son 5 günlük veriler · USD/gram</small></div> : <small>{fetchingMetal ? 'Gümüş grafiği yükleniyor…' : 'Geçmiş grafik henüz yüklenmedi.'}</small>}</div>}</div>}
      <div className="form-row"><label>Miktar<input inputMode="decimal" value={quantity} onChange={event => setQuantity(event.target.value)} placeholder="Örn. 10 veya 0,5" required/><small>{kind === 'gold' ? (unitFor(kind,preset) === 'gram' ? 'Gram cinsinden miktar' : 'Adet olarak miktar') : kind === 'crypto' ? 'Coin miktarı' : kind === 'equity' || kind === 'fund' ? 'Pay/adet miktarı' : 'Sahip olduğun miktar'}</small></label><label>Birim fiyat<input inputMode="decimal" value={unitPriceInput} onChange={event => { setUnitPriceInput(event.target.value); setPriceSource(''); setSource('') }} placeholder="Örn. 2.500,00" required/></label></div>
      <div className="form-row">{kind !== 'crypto' && kind !== 'gold' && <div><button type="button" className="secondary-button" onClick={() => void fetchEntryPrice(code.trim() || name.trim(), 'create')} disabled={fetchingEntryPrice}>{fetchingEntryPrice ? 'Fiyat alınıyor…' : 'Piyasa fiyatını yenile'}</button><small>Desteklenen piyasa enstrümanlarında fiyat otomatik alınır.</small></div>}<div className="budget-note"><b>Hesaplanan toplam</b><strong>{createTotalPreview ? formatMoney(createTotalPreview) : '—'}</strong><small>Miktar × birim fiyat</small></div></div>
      <div className="form-row">{kind !== 'crypto' && <label>Değer hangi para biriminde?<select value={currency} onChange={event => setCurrency(event.target.value)}><option value="TRY">Türk lirası (₺)</option><option value="USD">ABD doları ($)</option><option value="EUR">Euro (€)</option></select></label>}<label>Bu değer hangi tarihe ait?<input type="datetime-local" value={effectiveAt} onChange={event => setEffectiveAt(event.target.value)} required/></label></div>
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
            <p>Yeni miktarı ve birim fiyatı gir. Toplam değer otomatik hesaplanır; eski kayıt silinmez.</p>
            <div className="form-row"><label>Miktar<input inputMode="decimal" value={updateQuantity} onChange={event => setUpdateQuantity(event.target.value)} required/></label><label>Birim fiyat<input inputMode="decimal" value={updateUnitPrice} onChange={event => setUpdateUnitPrice(event.target.value)} required/></label></div>
            <div className="form-row">{holding.kind !== 'gold' && <div><button type="button" className="secondary-button" onClick={() => void fetchEntryPrice(holding.instrumentCode, 'update')} disabled={fetchingUpdatePrice}>{fetchingUpdatePrice ? 'Fiyat alınıyor…' : 'Piyasa fiyatını yenile'}</button><small>Desteklenmeyen varlıklarda birim fiyatı elle girebilirsin.</small></div>}<div className="budget-note"><b>Hesaplanan toplam</b><strong>{updateTotalPreview ? formatMoney(updateTotalPreview) : '—'}</strong><small>Miktar × birim fiyat</small></div></div>
            <div className="form-row"><label>Para birimi<select value={updateCurrency} onChange={event => setUpdateCurrency(event.target.value)}><option value="TRY">TRY</option><option value="USD">USD</option><option value="EUR">EUR</option></select></label><label>Tarih<input type="datetime-local" value={updateDate} onChange={event => setUpdateDate(event.target.value)} required/></label></div>
            <details><summary>Kaynak (isteğe bağlı)</summary><input value={updateSource} onChange={event => setUpdateSource(event.target.value)} maxLength={100} placeholder="Değerin kaynağı"/></details>
            <div className="form-actions"><button type="button" className="secondary-button" onClick={() => setUpdatingId('')}>Vazgeç</button><button className="primary-button" type="submit" disabled={busy}>Güncelle</button></div>
          </form>}
        </article>
      })}</div>}
    <p className="budget-note">Kripto varlıklar CoinGecko kataloğundan seçilir ve USD fiyatıyla izlenir. Mevcut para modeli birim fiyatı iki ondalıkla sakladığı için hassas yuvarlama sınırını aşan çok düşük fiyatlı token'lar şimdilik listelenmez. Altın, gümüş, hisse, fon ve ziynet altını için fiyat kapsamı ayrı sağlayıcı doğrulamasına bağlıdır. Spot fiyatlar alış-satış makası ve kuyumcu/borsa primlerini içermez; fiyatın kaynağı ve gözlem zamanı geçmişte saklanır. Portföy toplamlarında USD ve TRY varlıkları en yeni kayıtlı USD/TRY kuruyla birbirine çevrilir; EUR ve diğer para birimleri bu iki toplamın dışında kalır. Aynı parayı hem hesap bakiyesinde hem varlık olarak kaydetmek toplam servetini iki kez sayabilir.</p>
  </div>
}
