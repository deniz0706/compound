import { findApplicableRate } from './consolidated-net-worth'
import { convertMoney, EXCHANGE_RATE_SCALE, type ExchangeRate } from './exchange-rate'
import { createMoney, type Money } from './money'
import {
  calculateAssetValuationValue, quantityToNumber, resolveAssetKind, unitPriceToNumber,
  type AssetHolding, type AssetKind, type AssetValuation
} from './asset'

export const STALE_AFTER_MS = 5 * 24 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
/** Provider price points older than this are ignored in favour of the stored snapshot price. */
const PROVIDER_PRICE_MAX_AGE_MS = 36 * 60 * 60 * 1000

export function latestValuation(holdingId: string, valuations: AssetValuation[], atMs = Number.POSITIVE_INFINITY): AssetValuation | undefined {
  let best: AssetValuation | undefined
  let bestTime = Number.NEGATIVE_INFINITY
  for (const valuation of valuations) {
    if (valuation.deleted_at !== null || valuation.holdingId !== holdingId) continue
    const time = Date.parse(valuation.effectiveAt)
    if (!Number.isFinite(time) || time > atMs) continue
    if (!best || time > bestTime || (time === bestTime && valuation.updated_at > best.updated_at)) {
      best = valuation
      bestTime = time
    }
  }
  return best
}

export interface PortfolioRow {
  holding: AssetHolding
  kind: AssetKind
  valuation: AssetValuation | null
  value: Money | null
  /** null when there is no valuation or no TRY exchange rate for the value's currency. */
  valueTryMinor: number | null
  stale: boolean
}

export interface PortfolioSummary {
  rows: PortfolioRow[]
  totalTryMinor: number
  totalUsdMinor: number | null
  missingCurrencies: string[]
}

/** Exact integer summary using the same rate rules as consolidated net worth. */
export function buildPortfolio(holdings: AssetHolding[], valuations: AssetValuation[], rates: ExchangeRate[], at = new Date()): PortfolioSummary {
  const rows: PortfolioRow[] = []
  const missing = new Set<string>()
  let total = 0
  for (const holding of holdings) {
    if (holding.deleted_at !== null) continue
    const valuation = latestValuation(holding.id, valuations, at.getTime()) ?? null
    let value: Money | null = null
    let valueTryMinor: number | null = null
    let stale = true
    if (valuation) {
      try {
        value = calculateAssetValuationValue(valuation)
        stale = at.getTime() - Date.parse(valuation.effectiveAt) > STALE_AFTER_MS
        if (value.currency === 'TRY') valueTryMinor = value.minorUnits
        else {
          const rate = findApplicableRate(rates, value.currency, 'TRY', at)
          if (rate) valueTryMinor = convertMoney(value, rate).minorUnits
          else missing.add(value.currency)
        }
      } catch {
        value = null
        valueTryMinor = null
      }
    }
    if (valueTryMinor !== null) total += valueTryMinor
    rows.push({ holding, kind: resolveAssetKind(holding), valuation, value, valueTryMinor, stale })
  }
  let totalUsdMinor: number | null = null
  const usdRate = findApplicableRate(rates, 'TRY', 'USD', at)
  if (usdRate) {
    try { totalUsdMinor = convertMoney(createMoney(total, 'TRY'), usdRate).minorUnits } catch { totalUsdMinor = null }
  }
  return { rows, totalTryMinor: total, totalUsdMinor, missingCurrencies: [...missing].sort() }
}

export interface PriceHistoryPoint { timestamp: number; price: number }
/** Provider price history in major units of `currency`, sorted ascending by timestamp. */
export interface HoldingPriceHistory { currency: string; points: PriceHistoryPoint[] }
export interface PortfolioSeriesPoint { timestamp: number; valueTry: number }
export interface PortfolioSeries {
  points: PortfolioSeriesPoint[]
  missingCurrencies: string[]
  /** True when some points used the earliest stored FX rate because no earlier rate existed. */
  fxApproximated: boolean
}
export type PortfolioRange = '1w' | '1m' | 'all'

export function resolveRangeStart(range: PortfolioRange, holdings: AssetHolding[], valuations: AssetValuation[], nowMs: number, holdingIds?: string[]): number {
  if (range === '1w') return nowMs - 7 * DAY_MS
  if (range === '1m') return nowMs - 30 * DAY_MS
  const ids = holdingIds ? new Set(holdingIds) : null
  const activeIds = new Set(holdings.filter(item => item.deleted_at === null && (!ids || ids.has(item.id))).map(item => item.id))
  let earliest = Number.POSITIVE_INFINITY
  for (const valuation of valuations) {
    if (valuation.deleted_at !== null || !activeIds.has(valuation.holdingId)) continue
    const time = Date.parse(valuation.effectiveAt)
    if (Number.isFinite(time) && time < earliest) earliest = time
  }
  if (!Number.isFinite(earliest)) return nowMs - 7 * DAY_MS
  return Math.min(earliest, nowMs - DAY_MS)
}

function lastPointAtOrBefore(points: PriceHistoryPoint[], t: number): PriceHistoryPoint | undefined {
  let low = 0
  let high = points.length - 1
  let found = -1
  while (low <= high) {
    const mid = (low + high) >> 1
    if (points[mid].timestamp <= t) { found = mid; low = mid + 1 } else high = mid - 1
  }
  return found >= 0 ? points[found] : undefined
}

interface FxEntry { time: number; multiplier: number }

function buildFxTable(rates: ExchangeRate[], currencies: Set<string>): Map<string, FxEntry[]> {
  const table = new Map<string, FxEntry[]>()
  for (const currency of currencies) {
    if (currency === 'TRY') continue
    const entries: Array<FxEntry & { manual: number }> = []
    for (const rate of rates) {
      if (rate.deleted_at !== null) continue
      const direct = rate.baseCurrency === currency && rate.quoteCurrency === 'TRY'
      const inverse = rate.baseCurrency === 'TRY' && rate.quoteCurrency === currency
      if (!direct && !inverse) continue
      const time = Date.parse(rate.effectiveAt)
      if (!Number.isFinite(time)) continue
      const quotePerBase = rate.rateScaled / EXCHANGE_RATE_SCALE
      entries.push({ time, multiplier: direct ? quotePerBase : 1 / quotePerBase, manual: rate.source === 'manual' ? 1 : 0 })
    }
    entries.sort((a, b) => a.time - b.time || a.manual - b.manual)
    table.set(currency, entries)
  }
  return table
}

/**
 * Portfolio value over time = quantity(t) × price(t).
 * Quantity comes from the latest valuation snapshot at or before t. Price comes from provider
 * history when it is newer than that snapshot, otherwise from the snapshot itself. Values are
 * converted to TRY with the FX rate known at t. Chart values are floating point for display only.
 */
export function buildPortfolioSeries(input: {
  holdings: AssetHolding[]
  valuations: AssetValuation[]
  rates: ExchangeRate[]
  priceHistory?: Map<string, HoldingPriceHistory>
  from: number
  to: number
  points?: number
  holdingIds?: string[]
}): PortfolioSeries {
  const count = Math.max(2, Math.min(input.points ?? 60, 400))
  const ids = input.holdingIds ? new Set(input.holdingIds) : null
  const active = input.holdings.filter(item => item.deleted_at === null && (!ids || ids.has(item.id)))
  const snapshots = new Map<string, Array<{ time: number; valuation: AssetValuation }>>()
  const currencies = new Set<string>()
  for (const holding of active) {
    const list = input.valuations
      .filter(item => item.deleted_at === null && item.holdingId === holding.id)
      .map(item => ({ time: Date.parse(item.effectiveAt), valuation: item }))
      .filter(item => Number.isFinite(item.time))
      .sort((a, b) => a.time - b.time || a.valuation.updated_at.localeCompare(b.valuation.updated_at))
    snapshots.set(holding.id, list)
    for (const item of list) currencies.add(item.valuation.unitPrice.currency)
    const history = input.priceHistory?.get(holding.id)
    if (history) currencies.add(history.currency)
  }
  const fx = buildFxTable(input.rates, currencies)
  const missing = new Set<string>()
  let approximated = false
  const span = input.to - input.from
  const points: PortfolioSeriesPoint[] = []
  for (let index = 0; index < count; index++) {
    const t = span <= 0 ? input.to : input.from + (span * index) / (count - 1)
    let total = 0
    for (const holding of active) {
      const list = snapshots.get(holding.id) ?? []
      let current: { time: number; valuation: AssetValuation } | undefined
      for (let k = list.length - 1; k >= 0; k--) {
        if (list[k].time <= t) { current = list[k]; break }
      }
      if (!current) continue
      const valuation = current.valuation
      let currency: string = valuation.unitPrice.currency
      let price = unitPriceToNumber(valuation.unitPrice, valuation.unitPriceExtraDigits ?? 0)
      const history = input.priceHistory?.get(holding.id)
      if (history) {
        const point = lastPointAtOrBefore(history.points, t)
        if (point && point.timestamp > current.time && t - point.timestamp <= PROVIDER_PRICE_MAX_AGE_MS) {
          price = point.price
          currency = history.currency
        }
      }
      let multiplier = 1
      if (currency !== 'TRY') {
        const entries = fx.get(currency) ?? []
        if (!entries.length) { missing.add(currency); continue }
        let chosen: FxEntry | undefined
        for (let k = entries.length - 1; k >= 0; k--) {
          if (entries[k].time <= t) { chosen = entries[k]; break }
        }
        if (!chosen) { chosen = entries[0]; approximated = true }
        multiplier = chosen.multiplier
      }
      total += quantityToNumber(valuation.quantityScaled) * price * multiplier
    }
    points.push({ timestamp: t, valueTry: total })
  }
  return { points, missingCurrencies: [...missing].sort(), fxApproximated: approximated }
}

export interface SeriesChange { start: number; end: number; change: number; percent: number | null }

/** Baseline is the first non-zero point so a holding bought mid-range is not compared against zero. */
export function describeChange(points: PortfolioSeriesPoint[]): SeriesChange | null {
  const startIndex = points.findIndex(point => point.valueTry > 0)
  if (startIndex < 0) return null
  const start = points[startIndex].valueTry
  const end = points[points.length - 1].valueTry
  return { start, end, change: end - start, percent: start > 0 ? ((end - start) / start) * 100 : null }
}
