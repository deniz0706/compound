import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Archive, Link2, Plus, RefreshCw, Wallet } from 'lucide-react'
import './assets.css'
import {
  ASSET_KIND_LABELS, ASSET_KINDS, calculateAssetValuationValue, formatUnitPrice, parseAssetQuantity, parseUnitPriceInput, quantityToNumber,
  unitPriceToInput, unitPricesEqual, type AssetHolding, type AssetKind, type AssetValuation
} from '../../domain/asset'
import {
  buildPortfolio, buildPortfolioSeries, describeChange, latestValuation, resolveRangeStart,
  type HoldingPriceHistory, type PortfolioRange, type SeriesChange
} from '../../domain/asset-portfolio'
import { type ExchangeRate } from '../../domain/exchange-rate'
import { findApplicableRate } from '../../domain/consolidated-net-worth'
import { ASSET_DISPLAY_CURRENCIES, convertAssetChartValue, convertAssetDisplayValue, sumAssetDisplayValues } from '../../domain/asset-display'
import type { FinancialAccount } from '../../domain/account'
import { formatMoney, parseMoneyInput, type CurrencyCode } from '../../domain/money'
import { calculateAssetTradeAmounts, type AssetTradeSide } from '../../domain/asset-trade'
import type { FinancialTransaction } from '../../domain/transaction'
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
  onTrade: (principal: FinancialTransaction, fee: FinancialTransaction | undefined, valuation: AssetValuation) => Promise<void>
  /** Kept for compatibility with older App wiring. The panel now talks to the market providers itself. */
  onRefreshPrices?: () => Promise<number>
  onFetchMarketPrice?: (instrumentCode: string) => Promise<MarketPrice | null>
  onSearchCrypto?: (query: string) => Promise<CryptoMarketInstrument[]>
  onFetchCryptoHistory?: (instrumentId: string) => Promise<MarketHistoryPoint[]>
  onFetchMetalHistory?: (symbol: 'xau' | 'silver') => Promise<MarketHistoryPoint[]>
}

const REFRESH_KEY = 'compound.assets.lastMarketRefreshAt'
const REFRESH_ATTEMPT_KEY = 'compound.assets.lastMarketRefreshAttemptAt'
const AUTO_RETRY_INTERVAL_MS = 60 * 60 * 1000
const AUTO_REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000
const MIN_AUTO_RECORD_GAP_MS = 24 * 60 * 60 * 1000
const RANGE_LABELS: Record<PortfolioRange, string> = { '1w': '1 Hafta', '1m': '1 Ay', all: 'Tüm zamanlar' }
const HISTORY_RANGE: Record<PortfolioRange, PriceHistoryRange> = { '1w': '1w', '1m': '1m', all: '1y' }
const accountRepository = new IndexedDbAccountRepository()
const assetRepository = new IndexedDbAssetRepository()
const tryFormatter = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 2 })

function quantityLabel(scaled: number, unit: string) {
  return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 6 }).format(quantityToNumber(scaled)) + ' ' + unit
}

function formatMajorCurrency(value: number, currency: CurrencyCode) {
  return new Intl.NumberFormat('tr-TR', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value)
}

function changeLabel(change: SeriesChange, currency: CurrencyCode, rates: ExchangeRate[]) {
  const sign = change.change > 0 ? '+' : change.change < 0 ? '−' : ''
  const converted = convertAssetChartValue(Math.abs(change.change), currency, rates)
  const amount = converted === null ? tryFormatter.format(Math.abs(change.change)) : formatMajorCurrency(converted, currency)
  const percent = change.percent === null ? '' : ' (' + sign + Math.abs(change.percent).toFixed(2) + '%)'
  return sign + amount + percent
}

function describeMarketMovement(points: MarketHistoryPoint[], now = Date.now()) {
  if (points.length < 2) return null
  const sorted = [...points].sort((a, b) => a.timestamp - b.timestamp)
  const current = sorted[sorted.length - 1]
  const target = now - 24 * 60 * 60 * 1000
  const baseline = sorted.reduce<MarketHistoryPoint | null>((best, point) =>
    Math.abs(point.timestamp - target) < (best ? Math.abs(best.timestamp - target) : Number.POSITIVE_INFINITY) ? point : best, null)
  if (!baseline || baseline === current || Math.abs(baseline.timestamp - target) > 18 * 60 * 60 * 1000) return null
  const change = current.price - baseline.price
  return { change, percent: baseline.price > 0 ? change / baseline.price * 100 : null }
}

function formatMarketUnitPrice(value: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: value >= 1 ? 2 : 8 }).format(value)
}

export function AssetsPanel({ holdings, valuations, exchangeRates, onCreate, onAddValuation, onArchive, onTrade }: Props) {
  const [showAdd, setShowAdd] = useState(false)
  const [kindFilter, setKindFilter] = useState<'all' | AssetKind>('all')
  const [accountFilter, setAccountFilter] = useState('all')
  const [range, setRange] = useState<PortfolioRange>('1m')
  const [displayCurrency, setDisplayCurrency] = useState<CurrencyCode>(() => {
    try {
      const saved = localStorage.getItem('compound.assets.displayCurrency')
      return saved && ASSET_DISPLAY_CURRENCIES.includes(saved) ? saved : 'TRY'
    } catch { return 'TRY' }
  })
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
  const [tradeHoldingId, setTradeHoldingId] = useState('')
  const [tradeSide, setTradeSide] = useState<AssetTradeSide>('buy')
  const [tradeQuantity, setTradeQuantity] = useState('')
  const [tradeUnitPrice, setTradeUnitPrice] = useState('')
  const [tradeFees, setTradeFees] = useState('0')
  const [tradeAccountId, setTradeAccountId] = useState('')
  const [tradeDate, setTradeDate] = useState(localDateTimeString())
  const [tradeBusy, setTradeBusy] = useState(false)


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
  const linkableAccounts = useMemo(() => accounts.filter(account => account.deleted_at === null && account.archivedAt == null && account.type !== 'credit' && account.openingBalance.currency !== 'XAU'), [accounts])
  const portfolio = useMemo(() => buildPortfolio(active, valuations, exchangeRates), [active, valuations, exchangeRates])
  useEffect(() => {
    try { localStorage.setItem('compound.assets.displayCurrency', displayCurrency) } catch { /* preference storage may be unavailable */ }
  }, [displayCurrency])
  const displayRows = useMemo(() => portfolio.rows.map(row => ({
    ...row,
    displayValue: convertAssetDisplayValue(row.value, displayCurrency, exchangeRates)
  })), [portfolio.rows, displayCurrency, exchangeRates])
  const displayTotal = useMemo(() => sumAssetDisplayValues(displayRows.map(row => row.displayValue)), [displayRows])
  const displayMissingCurrencies = [...new Set(displayRows.filter(row => row.value && !row.displayValue).map(row => row.value!.currency))].sort()

  const refreshPrices = useCallback(async (force: boolean) => {
    if (refreshingRef.current) return
    refreshingRef.current = true
    setRefreshing(true)
    try { localStorage.setItem(REFRESH_ATTEMPT_KEY, String(Date.now())) } catch { /* storage may be unavailable */ }
    try {
      const { holdings: currentHoldings, valuations: currentValuations } = latest.current
      const supported = currentHoldings.filter(item => item.deleted_at === null && supportedMarketCode(item.instrumentCode))
      if (!supported.length) { if (force) setMessage('Otomatik fiyat desteği olan bir varlık yok. Altın, gümüş ve kripto destekleniyor.'); return }
      const due = supported.filter(item => {
        const valuation = latestValuation(item.id, currentValuations)
        return valuation !== undefined && (force || Date.now() - Date.parse(valuation.effectiveAt) > MIN_AUTO_RECORD_GAP_MS)
      })
      if (!due.length) {
        try { localStorage.setItem(REFRESH_KEY, String(Date.now())) } catch { /* storage may be unavailable */ }
        if (force) setMessage('Fiyatlar son 24 saat içinde güncellenmiş; yeni değer kaydı oluşturulmadı.')
        return
      }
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
      let lastSuccess = 0
      let lastAttempt = 0
      try {
        lastSuccess = Number(localStorage.getItem(REFRESH_KEY) || 0)
        lastAttempt = Number(localStorage.getItem(REFRESH_ATTEMPT_KEY) || 0)
      } catch { /* refresh on next tick */ }
      const now = Date.now()
      if ((!Number.isFinite(lastSuccess) || now - lastSuccess >= AUTO_REFRESH_INTERVAL_MS) &&
          (!Number.isFinite(lastAttempt) || now - lastAttempt >= AUTO_RETRY_INTERVAL_MS)) void refreshPrices(false)
    }
    tick()
    const timer = window.setInterval(tick, 5 * 60 * 1000)
    return () => window.clearInterval(timer)
  }, [refreshPrices])

  useEffect(() => {
    const targets = active.filter(item => supportedMarketCode(item.instrumentCode))
    if (!targets.length) return
    let cancelled = false
    const ranges = [...new Set<PriceHistoryRange>([HISTORY_RANGE[range], '1w'])]
    void (async () => {
      let changed = false
      for (const holding of targets) {
        if (cancelled) return
        const code = supportedMarketCode(holding.instrumentCode) as string
        for (const historyRange of ranges) {
          const key = code + ':' + historyRange
          const cached = historyCache.current.get(key)
          if (cached && Date.now() - cached.fetchedAt < 15 * 60 * 1000) continue
          try {
            const points = await fetchInstrumentPriceHistory(code, historyRange)
            historyCache.current.set(key, { fetchedAt: Date.now(), points })
          } catch {
            historyCache.current.set(key, { fetchedAt: Date.now(), points: [] })
          }
          changed = true
          if (cancelled) return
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

  const chartRateAvailable = displayCurrency === 'TRY' || Boolean(findApplicableRate(exchangeRates, 'TRY', displayCurrency, new Date()))
  const chartCurrency: CurrencyCode = chartRateAvailable ? displayCurrency : 'TRY'
  const chartPoints = series.points.map(point => ({
    timestamp: point.timestamp,
    value: convertAssetChartValue(point.valueTry, chartCurrency, exchangeRates) ?? point.valueTry
  }))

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
    const items = displayRows.filter(row => row.kind === kind)
    const total = sumAssetDisplayValues(items.map(row => row.displayValue))
    return { kind, count: items.length, totalMinor: total?.minorUnits ?? null }
  }).filter(item => item.count > 0)

  const visibleRows = displayRows
    .filter(row => (kindFilter === 'all' || row.kind === kindFilter) &&
      (accountFilter === 'all' || (accountFilter === 'none' ? !row.holding.accountId : row.holding.accountId === accountFilter)))
    .sort((a, b) => (b.displayValue?.minorUnits ?? -1) - (a.displayValue?.minorUnits ?? -1) || a.holding.name.localeCompare(b.holding.name, 'tr'))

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


  const beginTrade = (holding: AssetHolding, side: AssetTradeSide) => {
    const valuation = latestValuation(holding.id, valuations)
    if (!valuation) { setMessage('İşlem kaydetmeden önce varlığın başlangıç miktarını ve fiyatını gir.'); return }
    const eligible = accounts.filter(account =>
      account.deleted_at === null && account.archivedAt == null &&
      account.type !== 'credit' && account.openingBalance.currency !== 'XAU' &&
      (!holding.accountId || holding.accountId === account.id)
    )
    if (!eligible.length) { setMessage('Bu varlık için uygun bir nakit/banka hesabı bulunamadı.'); return }
    const selected = eligible.find(account => account.id === holding.accountId) ?? eligible[0]
    setTradeHoldingId(holding.id)
    setTradeSide(side)
    setTradeAccountId(selected.id)
    setTradeQuantity('')
    setTradeUnitPrice(valuation.unitPrice.currency === selected.openingBalance.currency
      ? unitPriceToInput(valuation.unitPrice, valuation.unitPriceExtraDigits ?? 0) : '')
    setTradeFees('0')
    setTradeDate(localDateTimeString())
    setMessage('')
  }

  const submitTrade = async (holding: AssetHolding, event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setMessage('')
    setTradeBusy(true)
    try {
      const latest = latestValuation(holding.id, valuations)
      if (!latest) throw new Error('İşlem için başlangıç değerlemesi bulunamadı.')
      const account = accounts.find(item => item.id === tradeAccountId && item.deleted_at === null && item.archivedAt == null)
      if (!account || account.type === 'credit' || account.openingBalance.currency === 'XAU') throw new Error('Etkin bir nakit veya banka hesabı seç.')
      if (holding.accountId && holding.accountId !== account.id) throw new Error('Bu varlık başka bir hesaba bağlı; işlemi o hesap üzerinden kaydet.')
      const quantityScaled = parseAssetQuantity(tradeQuantity)
      if (tradeSide === 'sell' && quantityScaled > latest.quantityScaled) throw new Error('Satış miktarı mevcut miktarı aşamaz.')
      const price = parseUnitPriceInput(tradeUnitPrice, account.openingBalance.currency)
      const fees = parseMoneyInput(tradeFees || '0', account.openingBalance.currency)
      const occurredAt = new Date(tradeDate).toISOString()
      const amounts = calculateAssetTradeAmounts({
        side: tradeSide, holdingId: holding.id, quantityScaled,
        executionUnitPrice: price.unitPrice, unitPriceExtraDigits: price.extraDigits,
        fees, occurredAt
      })
      const nextQuantity = tradeSide === 'buy'
        ? latest.quantityScaled + quantityScaled
        : latest.quantityScaled - quantityScaled
      if (!Number.isSafeInteger(nextQuantity)) throw new RangeError('İşlem sonrası miktar güvenli sayı sınırını aşıyor.')
      const tradeId = crypto.randomUUID()
      const allocation = {
        tradeId, holdingId: holding.id, side: tradeSide, quantityScaled,
        grossMinorUnits: amounts.gross.minorUnits, feeMinorUnits: amounts.fees.minorUnits
      }
      const principal: FinancialTransaction = {
        ...newRecordMetadata(), kind: tradeSide === 'buy' ? 'expense' : 'income',
        amount: amounts.gross, title: holding.name + (tradeSide === 'buy' ? ' alış işlemi' : ' satış işlemi'),
        categoryId: null, accountId: account.id, destinationAccountId: null,
        occurredAt, note: 'Varlık işlemi anapara hareketi',
        assetTradeAllocation: { ...allocation, role: 'principal' }
      }
      const fee: FinancialTransaction | undefined = amounts.fees.minorUnits > 0 ? {
        ...newRecordMetadata(), kind: 'expense', amount: amounts.fees,
        title: holding.name + ' işlem masrafı', categoryId: null,
        accountId: account.id, destinationAccountId: null, occurredAt,
        note: 'Varlık işlemi masrafı',
        assetTradeAllocation: { ...allocation, role: 'fee' }
      } : undefined
      const nextValuation: AssetValuation = {
        ...newRecordMetadata(), holdingId: holding.id, quantityScaled: nextQuantity,
        unitPrice: price.unitPrice, unitPriceExtraDigits: price.extraDigits,
        effectiveAt: occurredAt, sourceLabel: tradeSide === 'buy' ? 'Alış işlemi' : 'Satış işlemi'
      }
      await onTrade(principal, fee, nextValuation)
      setTradeHoldingId('')
      setMessage(tradeSide === 'buy' ? 'Alış kaydedildi; hesap bakiyesi ve portföy miktarı birlikte güncellendi.' : nextQuantity === 0
        ? 'Son satış kaydedildi; varlık kapatıldı ve satış tutarı hesaba işlendi.'
        : 'Satış kaydedildi; hesap bakiyesi ve portföy miktarı birlikte güncellendi.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Varlık işlemi kaydedilemedi.')
    } finally {
      setTradeBusy(false)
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
    <div className="budget-note">Banka döviz ve gram altın hesaplarını burada ayrıca varlık olarak ekleme. Bunları Cüzdan bölümündeki hesap olarak aç; böylece aynı birikimi iki kez saymazsın. Fiziksel altın, kripto, hisse ve fon gibi ayrı tuttuğun yatırımlar burada izlenir.</div>
    <div className="section-heading section-heading-top">
      <div><h2>Varlıklarım</h2><p>Neye sahip olduğunu ve bugün kaç para ettiğini tek yerden takip et.</p></div>
      <div className="asset-actions">
        <button className="secondary-button" onClick={() => void refreshPrices(true)} disabled={refreshing}><RefreshCw size={15}/> {refreshing ? 'Fiyatlar alınıyor…' : 'Fiyatları güncelle'}</button>
        <button className="primary-button" onClick={() => setShowAdd(value => !value)}><Plus size={16}/> Varlık ekle</button>
      </div>
    </div>

    <section className="asset-overview">
      <div className="asset-overview-main">
        <div><span className="asset-eyebrow">TOPLAM PORTFÖY DEĞERİ</span><strong>{displayTotal ? formatMoney(displayTotal) : '—'}</strong><small>{displayRows.length} aktif varlık · seçtiğin para biriminde</small></div>
        <label className="asset-currency-select">Görüntüleme para birimi
          <select value={displayCurrency} onChange={event => setDisplayCurrency(event.target.value)}>
            {ASSET_DISPLAY_CURRENCIES.map(currency => <option key={currency} value={currency}>{currency}</option>)}
          </select>
        </label>
      </div>
      <div className="asset-overview-secondary">
        <div><span>TRY toplamı</span><b>{formatMoney(totalMoney)}</b></div>
        <div><span>USD toplamı</span><b>{portfolio.totalUsdMinor === null ? '—' : formatMoney({ minorUnits: portfolio.totalUsdMinor, currency: 'USD' })}</b></div>
        <div><span>Değerlenen varlık</span><b>{displayRows.filter(row => row.displayValue !== null).length} / {displayRows.length}</b></div>
      </div>
    </section>
    {displayMissingCurrencies.length > 0 && <p className="budget-note" role="status">{displayMissingCurrencies.join(', ')} para birimindeki varlıklar için {displayCurrency} kuru kayıtlı değil; bunlar seçili para birimindeki toplama dahil edilmedi. Döviz & Kurlar bölümünden gerekli kuru ekleyebilirsin.</p>}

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
          <strong>{formatMajorCurrency(chartPoints.length ? chartPoints[chartPoints.length - 1].value : 0, chartCurrency)}</strong>
        </div>
        <div className="asset-pills small" role="tablist" aria-label="Grafik aralığı">
          {(Object.keys(RANGE_LABELS) as PortfolioRange[]).map(item => <button key={item} type="button" role="tab" aria-selected={range === item} className={'asset-pill' + (range === item ? ' active' : '')} onClick={() => setRange(item)}>{RANGE_LABELS[item]}</button>)}
        </div>
        {seriesChange && <p className={'asset-change ' + (seriesChange.change >= 0 ? 'up' : 'down')}>{changeLabel(seriesChange, chartCurrency, exchangeRates)} · {RANGE_LABELS[range]}</p>}
        <AssetValueChart points={chartPoints} ariaLabel="Portföy değeri grafiği" formatValue={value => formatMajorCurrency(value, chartCurrency)}/>
        <small className="asset-chart-note">Yeni alımlar da değeri artırır. {series.fxApproximated ? 'Bazı noktalarda o tarihten önce kayıtlı kur olmadığı için en eski kayıtlı kur kullanıldı. ' : ''}Kripto geçmişi piyasa verisinden, diğer varlıklar kayıtlı değerlerinden çizilir. {chartCurrency !== 'TRY' ? 'Geçmiş değerler güncel kurla ' + chartCurrency + ' cinsine çevrilir.' : 'Grafik ' + chartCurrency + ' cinsindedir.'} {!chartRateAvailable ? 'Seçili para birimi için kur bulunamadığından grafik TRY gösteriliyor.' : ''}</small>
      </article>

      <div className="asset-pills" role="tablist" aria-label="Varlık türü filtresi">
        <button type="button" role="tab" aria-selected={kindFilter === 'all'} className={'asset-pill' + (kindFilter === 'all' ? ' active' : '')} onClick={() => setKindFilter('all')}>Tümü · {portfolio.rows.length}</button>
        {kindStats.map(item => <button key={item.kind} type="button" role="tab" aria-selected={kindFilter === item.kind} className={'asset-pill' + (kindFilter === item.kind ? ' active' : '')} onClick={() => setKindFilter(item.kind)}>{ASSET_KIND_LABELS[item.kind]} · {item.count}</button>)}
      </div>
      {kindFilter !== 'all' && <p className="budget-note">{ASSET_KIND_LABELS[kindFilter]} toplamı: <b>{kindStats.find(item => item.kind === kindFilter)?.totalMinor === null ? '—' : formatMoney({ minorUnits: kindStats.find(item => item.kind === kindFilter)?.totalMinor ?? 0, currency: displayCurrency })}</b></p>}
      {linkableAccounts.length > 0 && <label className="asset-account-filter">Hesaba göre<select value={accountFilter} onChange={event => setAccountFilter(event.target.value)}><option value="all">Tüm hesaplar</option><option value="none">Hesaba bağlı olmayanlar</option>{linkableAccounts.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>}

      <div className="assets-list">{visibleRows.map(row => {
        const holding = row.holding
        const valuation = row.valuation
        const marketCode = supportedMarketCode(holding.instrumentCode)
        const auto = Boolean(marketCode)
        const change = rowChanges.get(holding.id) ?? null
        const cachedMarketHistory = marketCode ? historyCache.current.get(marketCode + ':1w')?.points ?? [] : []
        const marketMovement = auto ? describeMarketMovement(cachedMarketHistory) : null
        const linked = accounts.find(account => account.id === holding.accountId)
        const history = valuations.filter(item => item.deleted_at === null && item.holdingId === holding.id).sort((a, b) => b.effectiveAt.localeCompare(a.effectiveAt))
        const showCode = (row.kind === 'equity' || row.kind === 'fund' || row.kind === 'other') && holding.instrumentCode !== holding.name
        return <article className="panel-card asset-card" key={holding.id}>
          <div className="panel-title">
            <div><h3>{holding.name}</h3><p>{ASSET_KIND_LABELS[row.kind]}{showCode ? ' · ' + holding.instrumentCode : ''}{auto ? ' · otomatik fiyat' : ' · elle fiyat'}</p></div>
            <strong>{row.displayValue ? formatMoney(row.displayValue) : row.value ? 'Kur bulunamadı' : 'Değer girilmemiş'}</strong>
          </div>
          {valuation && row.value ? <div className="budget-note">
            {quantityLabel(valuation.quantityScaled, holding.unit)} × {formatUnitPrice(valuation.unitPrice, valuation.unitPriceExtraDigits ?? 0)} · {new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(valuation.effectiveAt))}
            {row.stale ? (auto ? ' · Fiyat eski' : ' · Eski değer') : ''}
            {row.value.currency !== displayCurrency && <><br/><span className="asset-secondary-value">Kaynak değer: {formatMoney(row.value)}</span></>}
            {!row.displayValue && <><br/><span className="asset-secondary-value">{row.value.currency}/{displayCurrency} kuru kayıtlı değil</span></>}
          </div> : <div className="budget-note">Henüz değer kaydı yok.</div>}
          {change && <p className={'asset-change ' + (change.change >= 0 ? 'up' : 'down')}>{changeLabel(change, chartCurrency, exchangeRates)} · {RANGE_LABELS[range]}</p>}
          {auto && marketMovement && <p className={'asset-change ' + (marketMovement.change >= 0 ? 'up' : 'down')}>24 saatte {marketMovement.change >= 0 ? '+' : '−'}{formatMarketUnitPrice(Math.abs(marketMovement.change))} ({marketMovement.percent !== null ? (marketMovement.percent >= 0 ? '+' : '−') + Math.abs(marketMovement.percent).toFixed(2) + '%' : '—'}) · USD / birim</p>}
          {auto && cachedMarketHistory.length >= 2 && <div className="asset-card-market-history">
            <div><b>Piyasa fiyat geçmişi</b><small>Kaynağın sunduğu son günler · USD / birim</small></div>
            <AssetValueChart points={cachedMarketHistory.map(point => ({ timestamp: point.timestamp, value: point.price }))} ariaLabel={holding.name + ' piyasa fiyat geçmişi'} formatValue={formatMarketUnitPrice} height={76}/>
          </div>}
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
            <button className="secondary-button" onClick={() => beginTrade(holding, 'buy')}>Alış kaydet</button>
            <button className="secondary-button" onClick={() => beginTrade(holding, 'sell')}>Satış kaydet</button>
            <button className="secondary-button" onClick={() => beginUpdate(holding)}><RefreshCw size={14}/> Miktar / fiyat güncelle</button>
            <button className="subtle-button" onClick={() => void onArchive(holding.id)}><Archive size={14}/> Arşivle</button>
          </div>
          {tradeHoldingId === holding.id && <form className="entry-form" onSubmit={event => void submitTrade(holding, event)}>
            <h3>{holding.name} · alış / satış</h3>
            <p>İşlem anaparası ve masrafı ayrı defter hareketleri olarak kaydedilir. Tam satış varlığı kapatır. Birim fiyatı seçtiğin hesabın para biriminde gir.</p>
            <div className="form-row">
              <label>İşlem yönü<select value={tradeSide} onChange={event => setTradeSide(event.target.value as AssetTradeSide)}><option value="buy">Alış</option><option value="sell">Satış</option></select></label>
              <label>Nakit / banka hesabı<select value={tradeAccountId} onChange={event => { setTradeAccountId(event.target.value); setTradeUnitPrice('') }} required>
                {accounts.filter(account => account.deleted_at === null && account.archivedAt == null && account.type !== 'credit' && account.openingBalance.currency !== 'XAU' && (!holding.accountId || holding.accountId === account.id)).map(account => <option key={account.id} value={account.id}>{account.name} · {account.openingBalance.currency}</option>)}
              </select></label>
            </div>
            <div className="form-row">
              <label>Miktar ({holding.unit})<input inputMode="decimal" value={tradeQuantity} onChange={event => setTradeQuantity(event.target.value)} placeholder="Örn. 0,25" required/><small>Mevcut: {quantityLabel(valuation?.quantityScaled ?? 0, holding.unit)}</small></label>
              <label>Birim işlem fiyatı ({accounts.find(account => account.id === tradeAccountId)?.openingBalance.currency ?? '—'})<input inputMode="decimal" value={tradeUnitPrice} onChange={event => setTradeUnitPrice(event.target.value)} placeholder="İşlem fiyatı" required/></label>
            </div>
            <div className="form-row">
              <label>Masraf / komisyon ({accounts.find(account => account.id === tradeAccountId)?.openingBalance.currency ?? '—'})<input inputMode="decimal" value={tradeFees} onChange={event => setTradeFees(event.target.value)}/></label>
              <label>İşlem tarihi<input type="datetime-local" value={tradeDate} onChange={event => setTradeDate(event.target.value)} required/></label>
            </div>
            <div className="form-actions"><button type="button" className="secondary-button" onClick={() => setTradeHoldingId('')}>Vazgeç</button><button className="primary-button" type="submit" disabled={tradeBusy}>{tradeBusy ? 'Kaydediliyor…' : 'İşlemi kaydet'}</button></div>
          </form>}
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
