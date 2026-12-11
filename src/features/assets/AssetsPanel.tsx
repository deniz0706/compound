import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Archive, Coins, Link2, Plus, RefreshCw, Wallet } from 'lucide-react'
import './assets.css'
import {
  ASSET_KIND_LABELS, ASSET_KINDS, calculateAssetValuationValue, formatUnitPrice, parseAssetQuantity, parseUnitPriceInput, quantityToNumber,
  unitPriceToInput, unitPricesEqual, type AssetHolding, type AssetKind, type AssetValuation
} from '../../domain/asset'
import {
  buildPortfolio, buildPortfolioSeries, describeChange, latestValuation, resolveRangeStart,
  type HoldingPriceHistory, type PortfolioRange, type SeriesChange
} from '../../domain/asset-portfolio'
import { convertMoney, type ExchangeRate } from '../../domain/exchange-rate'
import { findApplicableRate } from '../../domain/consolidated-net-worth'
import type { FinancialAccount } from '../../domain/account'
import { formatMoney, type CurrencyCode } from '../../domain/money'
import { newRecordMetadata } from '../../domain/record'
import { localDateTimeString } from '../../domain/date'
import {
  fetchInstrumentPriceHistory, fetchSupportedMarketPrices, marketPriceToUnitPrice, supportedMarketCode,
  type CryptoMarketInstrument, type MarketHistoryPoint, type MarketPrice, type PriceHistoryRange
} from '../../infrastructure/market-price-provider'
import { IndexedDbAccountRepository } from '../../infrastructure/database/account-repository'
import { IndexedDbAssetRepository } from '../../infrastructure/database/asset-repository'
import { AddAssetPanel } from './AddAssetPanel'
import { AssetValueChart } from './AssetValueChart'

interface Props {
  holdings: AssetHolding[]
  valuations: AssetValuation[]
  exchangeRates: ExchangeRate[]
  onCreate: (holding: AssetHolding, valuation: AssetValuation) => Promise<void>
  onAddValuation: (valuation: AssetValuation) => Promise<void>
  onArchive: (id: string) => Promise<void>
  /** Kept for compatibility with older App wiring. The panel now talks to the market providers itself. */
  onRefreshPrices?: () => Promise<number>
  onFetchMarketPrice?: (instrumentCode: string) => Promise<MarketPrice | null>
  onSearchCrypto?: (query: string) => Promise<CryptoMarketInstrument[]>
  onFetchCryptoHistory?: (instrumentId: string) => Promise<MarketHistoryPoint[]>
  onFetchMetalHistory?: (symbol: 'xau' | 'silver') => Promise<MarketHistoryPoint[]>
}

const REFRESH_KEY = 'compound.assets.lastMarketRefreshAt'
const AUTO_REFRESH_INTERVAL_MS = 15 * 60 * 1000
const MIN_AUTO_RECORD_GAP_MS = 60 * 60 * 1000
const RANGE_LABELS: Record<PortfolioRange, string> = { '1w': '1 Hafta', '1m': '1 Ay', all: 'Tüm zamanlar' }
const HISTORY_RANGE: Record<PortfolioRange, PriceHistoryRange> = { '1w': '1w', '1m': '1m', all: '1y' }
const accountRepository = new IndexedDbAccountRepository()
const assetRepository = new IndexedDbAssetRepository()
const tryFormatter = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 2 })

function quantityLabel(scaled: number, unit: string) {
  return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 6 }).format(quantityToNumber(scaled)) + ' ' + unit
}

function changeLabel(change: SeriesChange) {
  const sign = change.change > 0 ? '+' : change.change < 0 ? '−' : ''
  const percent = change.percent === null ? '' : ' (' + sign + Math.abs(change.percent).toFixed(2) + '%)'
  return sign + tryFormatter.format(Math.abs(change.change)) + percent
}

export function AssetsPanel({ holdings, valuations, exchangeRates, onCreate, onAddValuation, onArchive }: Props) {
  const [showAdd, setShowAdd] = useState(false)
  const [kindFilter, setKindFilter] = useState<'all' | AssetKind>('all')
  const [accountFilter, setAccountFilter] = useState('all')
  const [range, setRange] = useState<PortfolioRange>('1m')
  const [message, setMessage] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [accounts, setAccounts] = useState<FinancialAccount[]>([])
  const [patches, setPatches] = useState<Record<string, AssetHolding>>({})
  const [historyVersion, setHistoryVersion] = useState(0)
  const [updatingId, setUpdatingId] = useState('')
  const [uQuantity, setUQuantity] = useState('')
  const [uPrice, setUPrice] = useState('')
  const [uCurrency, setUCurrency] = useState<CurrencyCode>('TRY')
  const [uDate, setUDate] = useState(localDateTimeString())
  const [uSource, setUSource] = useState('Manuel giriş')
  const [uBusy, setUBusy] = useState(false)
  const [uFetching, setUFetching] = useState(false)
  const [uAutoPriceReady, setUAutoPriceReady] = useState(false)

  const historyCache = useRef(new Map<string, { fetchedAt: number; points: MarketHistoryPoint[] }>())
  const latest = useRef({ holdings, valuations })
  latest.current = { holdings, valuations }
  const handlers = useRef({ onAddValuation })
  handlers.current = { onAddValuation }
  const refreshingRef = useRef(false)

  useEffect(() => {
    let cancelled = false
    void accountRepository.findAll().then(items => { if (!cancelled) setAccounts(items) }).catch(() => undefined)
    return () => { cancelled = true }
  }, [holdings.length])

  const active = useMemo(() => holdings.filter(item => item.deleted_at === null).map(item => {
    const patch = patches[item.id]
    return patch && patch.updated_at > item.updated_at ? patch : item
  }), [holdings, patches])
  const linkableAccounts = useMemo(() => accounts.filter(account => account.deleted_at === null && account.archivedAt == null && account.type !== 'credit'), [accounts])
  const portfolio = useMemo(() => buildPortfolio(active, valuations, exchangeRates), [active, valuations, exchangeRates])

  const refreshPrices = useCallback(async (force: boolean) => {
    if (refreshingRef.current) return
    refreshingRef.current = true
    setRefreshing(true)
    try {
      const { holdings: currentHoldings, valuations: currentValuations } = latest.current
      const supported = currentHoldings.filter(item => item.deleted_at === null && supportedMarketCode(item.instrumentCode))
      if (!supported.length) { if (force) setMessage('Otomatik fiyat desteği olan bir varlık yok. Altın, gümüş ve kripto destekleniyor.'); return }
      const due = supported.filter(item => {
        const valuation = latestValuation(item.id, currentValuations)
        return valuation !== undefined && (force || Date.now() - Date.parse(valuation.effectiveAt) > MIN_AUTO_RECORD_GAP_MS)
      })
      if (!due.length) { if (force) setMessage('Fiyatlar zaten güncel.'); return }
      const codes = [...new Set(due.map(item => supportedMarketCode(item.instrumentCode) as string))]
      const prices = await fetchSupportedMarketPrices(codes)
      let updated = 0
      for (const holding of due) {
        const code = supportedMarketCode(holding.instrumentCode)
        const price = prices.find(item => item.instrumentCode === code)
        const valuation = latestValuation(holding.id, currentValuations)
        if (!price || !valuation) continue
        if (Date.parse(price.observedAt) <= Date.parse(valuation.effectiveAt)) continue
        const next = marketPriceToUnitPrice(price.price, price.currency)
        const nextPrice = { minorUnits: next.minorUnits, currency: price.currency }
        if (unitPricesEqual(valuation.unitPrice, valuation.unitPriceExtraDigits ?? 0, nextPrice, next.extraDigits)) continue
        await handlers.current.onAddValuation({
          ...newRecordMetadata(), holdingId: holding.id, quantityScaled: valuation.quantityScaled, unitPrice: nextPrice,
          unitPriceExtraDigits: next.extraDigits, effectiveAt: price.observedAt, sourceLabel: price.source.slice(0, 100)
        })
        updated++
      }
      try { localStorage.setItem(REFRESH_KEY, String(Date.now())) } catch { /* storage may be unavailable */ }
      if (force) setMessage(updated + ' varlığın fiyatı güncellendi. Değişmeyen fiyatlar için yeni kayıt oluşturulmadı.')
    } catch (error) {
      if (force) setMessage(error instanceof Error ? error.message : 'Piyasa fiyatları alınamadı.')
    } finally {
      refreshingRef.current = false
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    const tick = () => {
      if (!latest.current.holdings.some(item => item.deleted_at === null && supportedMarketCode(item.instrumentCode))) return
      let last = 0
      try { last = Number(localStorage.getItem(REFRESH_KEY) || 0) } catch { /* refresh on next tick */ }
      if (!Number.isFinite(last) || Date.now() - last >= AUTO_REFRESH_INTERVAL_MS) void refreshPrices(false)
    }
    tick()
    const timer = window.setInterval(tick, 5 * 60 * 1000)
    return () => window.clearInterval(timer)
  }, [refreshPrices])

  useEffect(() => {
    const targets = active.filter(item => supportedMarketCode(item.instrumentCode))
    if (!targets.length) return
    let cancelled = false
    const historyRange = HISTORY_RANGE[range]
    void (async () => {
      let changed = false
      for (const holding of targets) {
        if (cancelled) return
        const code = supportedMarketCode(holding.instrumentCode) as string
        const key = code + ':' + historyRange
        const cached = historyCache.current.get(key)
        if (cached && Date.now() - cached.fetchedAt < 15 * 60 * 1000) continue
        try {
          const points = await fetchInstrumentPriceHistory(code, historyRange)
          historyCache.current.set(key, { fetchedAt: Date.now(), points })
          changed = true
        } catch {
          historyCache.current.set(key, { fetchedAt: Date.now(), points: [] })
          changed = true
          break
        }
      }
      if (changed && !cancelled) setHistoryVersion(version => version + 1)
    })()
    return () => { cancelled = true }
  }, [active, range])

  const priceHistory = useMemo(() => {
    const map = new Map<string, HoldingPriceHistory>()
    const historyRange = HISTORY_RANGE[range]
    for (const holding of active) {
      const code = supportedMarketCode(holding.instrumentCode)
      if (!code) continue
      const cached = historyCache.current.get(code + ':' + historyRange)
      if (!cached || !cached.points.length) continue
      map.set(holding.id, { currency: 'USD', points: cached.points.map(point => ({ timestamp: point.timestamp, price: point.price })).sort((a, b) => a.timestamp - b.timestamp) })
    }
    return map
    // historyVersion changes whenever the cache was filled.
  }, [active, range, historyVersion])

  const series = useMemo(() => {
    const nowMs = Date.now()
    const from = resolveRangeStart(range, active, valuations, nowMs)
    return buildPortfolioSeries({ holdings: active, valuations, rates: exchangeRates, priceHistory, from, to: nowMs, points: 72 })
  }, [active, valuations, exchangeRates, priceHistory, range])
  const seriesChange = describeChange(series.points)

  const rowChanges = useMemo(() => {
    const nowMs = Date.now()
    const map = new Map<string, SeriesChange | null>()
    for (const row of portfolio.rows) {
      const from = resolveRangeStart(range, active, valuations, nowMs, [row.holding.id])
      const rowSeries = buildPortfolioSeries({ holdings: active, valuations, rates: exchangeRates, priceHistory, from, to: nowMs, points: 24, holdingIds: [row.holding.id] })
      map.set(row.holding.id, describeChange(rowSeries.points))
    }
    return map
  }, [portfolio, active, valuations, exchangeRates, priceHistory, range])

  const kindStats = ASSET_KINDS.map(kind => {
    const items = portfolio.rows.filter(row => row.kind === kind)
    return { kind, count: items.length, totalTryMinor: items.reduce((sum, row) => sum + (row.valueTryMinor ?? 0), 0) }
  }).filter(item => item.count > 0)

  const visibleRows = portfolio.rows
    .filter(row => (kindFilter === 'all' || row.kind === kindFilter) &&
      (accountFilter === 'all' || (accountFilter === 'none' ? !row.holding.accountId : row.holding.accountId === accountFilter)))
    .sort((a, b) => (b.valueTryMinor ?? -1) - (a.valueTryMinor ?? -1) || a.holding.name.localeCompare(b.holding.name, 'tr'))

  const changeAccount = async (holding: AssetHolding, nextAccountId: string) => {
    setMessage('')
    try {
      const changed: AssetHolding = { ...holding, accountId: nextAccountId || null, updated_at: new Date().toISOString() }
      await assetRepository.updateHolding(changed)
      setPatches(current => ({ ...current, [holding.id]: changed }))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Hesap bağlantısı kaydedilemedi.')
    }
  }

  const beginUpdate = (holding: AssetHolding) => {
    const valuation = latestValuation(holding.id, valuations)
    setUpdatingId(holding.id)
    setUQuantity(valuation ? String(quantityToNumber(valuation.quantityScaled)).replace('.', ',') : '1')
    setUPrice(valuation ? unitPriceToInput(valuation.unitPrice, valuation.unitPriceExtraDigits ?? 0) : '')
    setUCurrency(valuation?.unitPrice.currency ?? 'TRY')
    setUAutoPriceReady(!supportedMarketCode(holding.instrumentCode))
    setUDate(localDateTimeString())
    setUSource('Manuel giriş')
    setMessage('')
  }

  const fetchUpdatePrice = async (holding: AssetHolding) => {
    const code = supportedMarketCode(holding.instrumentCode)
    if (!code) { setMessage('Bu varlık için otomatik fiyat kaynağı yok; birim fiyatı elle gir.'); return }
    setUFetching(true)
    setMessage('')
    try {
      const prices = await fetchSupportedMarketPrices([code])
      const price = prices.find(item => item.instrumentCode === code)
      if (!price) throw new Error('Güncel fiyat bulunamadı.')
      const stored = marketPriceToUnitPrice(price.price, price.currency)
      setUPrice(unitPriceToInput({ minorUnits: stored.minorUnits, currency: price.currency }, stored.extraDigits))
      setUCurrency(price.currency)
      setUSource(price.source.slice(0, 100))
      setUDate(localDateTimeString())
      setUAutoPriceReady(true)
    } catch (error) {
      setUAutoPriceReady(false)
      setMessage(error instanceof Error ? error.message : 'Piyasa fiyatı alınamadı.')
    } finally {
      setUFetching(false)
    }
  }

  useEffect(() => {
    if (!updatingId) return
    const holding = active.find(item => item.id === updatingId)
    if (holding && supportedMarketCode(holding.instrumentCode)) void fetchUpdatePrice(holding)
  }, [updatingId])

  const submitUpdate = async (holding: AssetHolding, event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setMessage('')
    setUBusy(true)
    try {
      const parsed = parseUnitPriceInput(uPrice, uCurrency)
      const valuation: AssetValuation = {
        ...newRecordMetadata(), holdingId: holding.id, quantityScaled: parseAssetQuantity(uQuantity), unitPrice: parsed.unitPrice,
        unitPriceExtraDigits: parsed.extraDigits, effectiveAt: new Date(uDate).toISOString(), sourceLabel: uSource || null
      }
      await onAddValuation(valuation)
      setUpdatingId('')
      setMessage('Yeni değer kaydedildi; önceki kayıtlar geçmişte korundu.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Değer kaydedilemedi.')
    } finally {
      setUBusy(false)
    }
  }

  const previewTotal = (() => {
    try {
      const parsed = parseUnitPriceInput(uPrice, uCurrency)
      const quantity = parseAssetQuantity(uQuantity)
      return formatMoney(calculateAssetValuationValue({ ...newRecordMetadata(), holdingId: 'preview', quantityScaled: quantity, unitPrice: parsed.unitPrice, unitPriceExtraDigits: parsed.extraDigits, effectiveAt: new Date().toISOString(), sourceLabel: null }))
    } catch { return '—' }
  })()

  const totalMoney = { minorUnits: portfolio.totalTryMinor, currency: 'TRY' }

  return <div className="assets-page">
    <div className="section-heading section-heading-top">
      <div><h2>Varlıklarım</h2><p>Neye sahip olduğunu ve bugün kaç para ettiğini tek yerden takip et.</p></div>
      <div className="asset-actions">
        <button className="secondary-button" onClick={() => void refreshPrices(true)} disabled={refreshing}><RefreshCw size={15}/> {refreshing ? 'Fiyatlar alınıyor…' : 'Fiyatları güncelle'}</button>
        <button className="primary-button" onClick={() => setShowAdd(value => !value)}><Plus size={16}/> Varlık ekle</button>
      </div>
    </div>

    <div className="stat-grid">
      <article className="stat-card"><div className="stat-icon income"><Wallet size={18}/></div><span>Takip edilen varlık</span><strong>{portfolio.rows.length}</strong><small>Altın, gümüş, hisse, fon, kripto ve diğerleri</small></article>
      <article className="stat-card"><div className="stat-icon"><Coins size={18}/></div><span>Portföy toplamı · TRY</span><strong>{formatMoney(totalMoney)}</strong><small>Kayıtlı kurlarla TRY'ye çevrilir</small></article>
      <article className="stat-card"><div className="stat-icon"><Coins size={18}/></div><span>Portföy toplamı · USD</span><strong>{portfolio.totalUsdMinor === null ? '—' : formatMoney({ minorUnits: portfolio.totalUsdMinor, currency: 'USD' })}</strong><small>{portfolio.totalUsdMinor === null ? 'USD/TRY kuru kayıtlı değil' : 'Toplamın USD karşılığı'}</small></article>
    </div>
    {portfolio.missingCurrencies.length > 0 && <p className="budget-note" role="status">{portfolio.missingCurrencies.join(', ')} için TRY kuru kayıtlı değil; bu varlıklar toplamda ve grafikte yer almıyor. Döviz & Kurlar sekmesinden kur çek.</p>}

    {showAdd && <AddAssetPanel
      accounts={linkableAccounts.map(account => ({ id: account.id, label: account.name + ' · ' + account.openingBalance.currency }))}
      exchangeRates={exchangeRates}
      onCancel={() => setShowAdd(false)}
      onSubmit={async (holding, valuation) => { await onCreate(holding, valuation); setShowAdd(false); setMessage('Varlık eklendi. Değeri portföyüne yansıtıldı.') }}
    />}

    {message && <p className="budget-note" role="status">{message}</p>}

    {portfolio.rows.length === 0 ? <div className="empty-state"><div className="empty-icon"><Wallet size={21}/></div><b>Henüz varlık eklememişsin</b><span>Altın, gümüş veya kripto için piyasadan ara; hisse ve fon için fiyatı kendin gir.</span></div> : <>
      <article className="panel-card asset-chart-card">
        <div className="panel-title">
          <div><h3>Portföy değeri</h3><p>Miktar × fiyat; fiyat değiştikçe toplam değer de değişir.</p></div>
          <strong>{tryFormatter.format(series.points.length ? series.points[series.points.length - 1].valueTry : 0)}</strong>
        </div>
        <div className="asset-pills small" role="tablist" aria-label="Grafik aralığı">
          {(Object.keys(RANGE_LABELS) as PortfolioRange[]).map(item => <button key={item} type="button" role="tab" aria-selected={range === item} className={'asset-pill' + (range === item ? ' active' : '')} onClick={() => setRange(item)}>{RANGE_LABELS[item]}</button>)}
        </div>
        {seriesChange && <p className={'asset-change ' + (seriesChange.change >= 0 ? 'up' : 'down')}>{changeLabel(seriesChange)} · {RANGE_LABELS[range]}</p>}
        <AssetValueChart points={series.points.map(point => ({ timestamp: point.timestamp, value: point.valueTry }))} ariaLabel="Portföy değeri grafiği" formatValue={value => tryFormatter.format(value)}/>
        <small className="asset-chart-note">Yeni alımlar da değeri artırır. {series.fxApproximated ? 'Bazı noktalarda o tarihten önce kayıtlı kur olmadığı için en eski kayıtlı kur kullanıldı. ' : ''}Kripto geçmişi piyasa verisinden, diğer varlıklar kayıtlı değerlerinden çizilir.</small>
      </article>

      <div className="asset-pills" role="tablist" aria-label="Varlık türü filtresi">
        <button type="button" role="tab" aria-selected={kindFilter === 'all'} className={'asset-pill' + (kindFilter === 'all' ? ' active' : '')} onClick={() => setKindFilter('all')}>Tümü · {portfolio.rows.length}</button>
        {kindStats.map(item => <button key={item.kind} type="button" role="tab" aria-selected={kindFilter === item.kind} className={'asset-pill' + (kindFilter === item.kind ? ' active' : '')} onClick={() => setKindFilter(item.kind)}>{ASSET_KIND_LABELS[item.kind]} · {item.count}</button>)}
      </div>
      {kindFilter !== 'all' && <p className="budget-note">{ASSET_KIND_LABELS[kindFilter]} toplamı: <b>{formatMoney({ minorUnits: kindStats.find(item => item.kind === kindFilter)?.totalTryMinor ?? 0, currency: 'TRY' })}</b></p>}
      {linkableAccounts.length > 0 && <label className="asset-account-filter">Hesaba göre<select value={accountFilter} onChange={event => setAccountFilter(event.target.value)}><option value="all">Tüm hesaplar</option><option value="none">Hesaba bağlı olmayanlar</option>{linkableAccounts.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>}

      <div className="assets-list">{visibleRows.map(row => {
        const holding = row.holding
        const valuation = row.valuation
        const auto = Boolean(supportedMarketCode(holding.instrumentCode))
        const change = rowChanges.get(holding.id) ?? null
        const linked = accounts.find(account => account.id === holding.accountId)
        const history = valuations.filter(item => item.deleted_at === null && item.holdingId === holding.id).sort((a, b) => b.effectiveAt.localeCompare(a.effectiveAt))
        const showCode = (row.kind === 'equity' || row.kind === 'fund' || row.kind === 'other') && holding.instrumentCode !== holding.name
        return <article className="panel-card asset-card" key={holding.id}>
          <div className="panel-title">
            <div><h3>{holding.name}</h3><p>{ASSET_KIND_LABELS[row.kind]}{showCode ? ' · ' + holding.instrumentCode : ''}{auto ? ' · otomatik fiyat' : ' · elle fiyat'}</p></div>
            <strong>{row.value ? formatMoney(row.value) : 'Değer girilmemiş'}</strong>
          </div>
          {valuation && row.value ? <div className="budget-note">
            {quantityLabel(valuation.quantityScaled, holding.unit)} × {formatUnitPrice(valuation.unitPrice, valuation.unitPriceExtraDigits ?? 0)} · {new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(valuation.effectiveAt))}
            {row.stale ? (auto ? ' · Fiyat eski' : ' · Eski değer') : ''}
            {row.value.currency !== 'TRY' && <><br/><span className="asset-secondary-value">{row.valueTryMinor !== null ? '≈ ' + formatMoney({ minorUnits: row.valueTryMinor, currency: 'TRY' }) : row.value.currency + '/TRY kuru kayıtlı değil'}</span></>}
            {row.value.currency === 'TRY' && (() => { const rate = findApplicableRate(exchangeRates, 'TRY', 'USD', new Date()); if (!rate) return null; try { return <><br/><span className="asset-secondary-value">≈ {formatMoney(convertMoney(row.value!, rate))}</span></> } catch { return null } })()}
          </div> : <div className="budget-note">Henüz değer kaydı yok.</div>}
          {change && <p className={'asset-change ' + (change.change >= 0 ? 'up' : 'down')}>{changeLabel(change)} · {RANGE_LABELS[range]}</p>}
          <label className="asset-account"><Link2 size={14}/>
            <select value={holding.accountId ?? ''} onChange={event => void changeAccount(holding, event.target.value)} aria-label={holding.name + ' bağlı hesap'}>
              <option value="">Hesaba bağlı değil</option>
              {linkableAccounts.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}
              {holding.accountId && !linkableAccounts.some(account => account.id === holding.accountId) && <option value={holding.accountId}>{linked ? linked.name + ' (arşivli)' : 'Bulunamayan hesap'}</option>}
            </select>
          </label>
          <details className="asset-history"><summary>Değer geçmişi · {history.length} kayıt</summary>
            {history.map(item => <div className="asset-history-row" key={item.id}><span>{new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.effectiveAt))}</span><b>{formatMoney(calculateAssetValuationValue(item))}</b><small>{quantityLabel(item.quantityScaled, holding.unit)} × {formatUnitPrice(item.unitPrice, item.unitPriceExtraDigits ?? 0)}</small></div>)}
          </details>
          <div className="asset-actions">
            <button className="secondary-button" onClick={() => beginUpdate(holding)}><RefreshCw size={14}/> Miktar / fiyat güncelle</button>
            <button className="subtle-button" onClick={() => void onArchive(holding.id)}><Archive size={14}/> Arşivle</button>
          </div>
          {updatingId === holding.id && <form className="entry-form" onSubmit={event => void submitUpdate(holding, event)}>
            <h3>Güncel miktar ve fiyat</h3>
            <p>Alım veya satımdan sonraki toplam miktarı ve birim fiyatı gir. Eski kayıtlar silinmez.</p>
            <div className="form-row">
              <label>Toplam miktar<input inputMode="decimal" value={uQuantity} onChange={event => setUQuantity(event.target.value)} required/></label>
              {auto ? <div className="asset-market-price-field"><span>Otomatik birim fiyat · {uCurrency}</span><strong>{uPrice || (uFetching ? 'Piyasa fiyatı alınıyor…' : 'Fiyat alınamadı')}</strong><small>Elle değiştirilemez</small></div> : <label>Birim fiyat ({uCurrency})<input inputMode="decimal" value={uPrice} onChange={event => { setUPrice(event.target.value); setUSource('Manuel giriş') }} required/></label>}
            </div>
            <div className="form-row">
              {auto ? <div><button type="button" className="secondary-button" onClick={() => void fetchUpdatePrice(holding)} disabled={uFetching}>{uFetching ? 'Fiyat alınıyor…' : 'Piyasa fiyatını getir'}</button></div> : <label>Para birimi<select value={uCurrency} onChange={event => setUCurrency(event.target.value)}><option value="TRY">TRY</option><option value="USD">USD</option><option value="EUR">EUR</option></select></label>}
              <div className="budget-note"><b>Hesaplanan toplam</b><strong>{previewTotal}</strong><small>Miktar × birim fiyat</small></div>
            </div>
            <label>Tarih<input type="datetime-local" value={uDate} onChange={event => setUDate(event.target.value)} required/></label>
            <div className="form-actions"><button type="button" className="secondary-button" onClick={() => setUpdatingId('')}>Vazgeç</button><button className="primary-button" type="submit" disabled={uBusy || (auto && (!uAutoPriceReady || uFetching))}>{uBusy ? 'Kaydediliyor…' : 'Kaydet'}</button></div>
          </form>}
        </article>
      })}</div>
    </>}

    <p className="budget-note">Altın, gümüş ve kripto fiyatları piyasa kaynaklarından gelir; ziynet altınları 24 ayar gram spot fiyatından türetilir ve kuyumcu makasını içermez. Hisse ve fon için otomatik kaynak yoktur, fiyatı sen girersin. Hesap bağlantısı yalnızca bilgi içindir: aynı parayı hem hesap bakiyesinde hem varlık olarak tutarsan net değerin iki kez sayılır.</p>
  </div>
}
