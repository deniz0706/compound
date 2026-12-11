import { describe, expect, it } from 'vitest'
import { newRecordMetadata } from './record'
import { EXCHANGE_RATE_SCALE, type ExchangeRate } from './exchange-rate'
import type { AssetHolding, AssetValuation } from './asset'
import { buildPortfolio, buildPortfolioSeries, describeChange, latestValuation, resolveRangeStart } from './asset-portfolio'

const DAY = 24 * 60 * 60 * 1000
const T0 = Date.parse('2026-12-01T00:00:00.000Z')

function holding(name: string, kind: AssetHolding['kind'] = 'crypto'): AssetHolding {
  return { ...newRecordMetadata(), name, kind, instrumentCode: 'CG:' + name.toLowerCase(), unit: 'coin', purity: null, note: null }
}
function valuation(holdingId: string, quantity: number, priceMinor: number, currency: string, at: number, extra = 0): AssetValuation {
  return { ...newRecordMetadata(), holdingId, quantityScaled: quantity * 1_000_000, unitPrice: { minorUnits: priceMinor, currency }, unitPriceExtraDigits: extra, effectiveAt: new Date(at).toISOString(), sourceLabel: 'Test' }
}
function usdTry(rate: number, at: number): ExchangeRate {
  return { ...newRecordMetadata(), baseCurrency: 'USD', quoteCurrency: 'TRY', rateScaled: rate * EXCHANGE_RATE_SCALE, effectiveAt: new Date(at).toISOString(), source: 'manual', sourceLabel: null }
}

describe('portfolio summary', () => {
  it('sums TRY and converted USD holdings exactly and reports missing rates', () => {
    const coin = holding('Coin')
    const gold = holding('Altin', 'gold')
    const eur = holding('Fon')
    const valuations = [
      valuation(coin.id, 2, 10000, 'USD', T0),
      valuation(gold.id, 3, 50000, 'TRY', T0),
      valuation(eur.id, 1, 10000, 'EUR', T0)
    ]
    const summary = buildPortfolio([coin, gold, eur], valuations, [usdTry(30, T0)], new Date(T0 + DAY))
    // 2 × $100 = $200 → 6000 TRY; 3 × 500 TRY = 1500 TRY
    expect(summary.totalTryMinor).toBe(600000 + 150000)
    expect(summary.missingCurrencies).toEqual(['EUR'])
    expect(summary.totalUsdMinor).toBe(25000)
    expect(summary.rows.find(row => row.holding.id === eur.id)?.valueTryMinor).toBeNull()
  })

  it('ignores archived holdings and valuations dated after the reference time', () => {
    const live = holding('Live')
    const archived = { ...holding('Old'), deleted_at: new Date(T0).toISOString() }
    const valuations = [valuation(live.id, 1, 1000, 'TRY', T0), valuation(live.id, 1, 9999, 'TRY', T0 + 5 * DAY), valuation(archived.id, 1, 5000, 'TRY', T0)]
    const summary = buildPortfolio([live, archived], valuations, [], new Date(T0 + DAY))
    expect(summary.rows).toHaveLength(1)
    expect(summary.totalTryMinor).toBe(1000)
    expect(latestValuation(live.id, valuations, T0 + DAY)?.unitPrice.minorUnits).toBe(1000)
  })

  it('uses extra price digits so cheap tokens keep their value', () => {
    const token = holding('Token')
    // 1,000,000 tokens × $0.00001234 = $12.34
    const summary = buildPortfolio([token], [valuation(token.id, 1_000_000, 1234, 'USD', T0, 6)], [usdTry(10, T0)], new Date(T0 + DAY))
    expect(summary.rows[0].value).toEqual({ minorUnits: 1234, currency: 'USD' })
    expect(summary.totalTryMinor).toBe(12340)
  })
})

describe('portfolio value series', () => {
  it('follows quantity × price: value rises with price and falls when price drops', () => {
    const coin = holding('Coin')
    const valuations = [valuation(coin.id, 10, 50000, 'TRY', T0)]
    const priceHistory = new Map([[coin.id, { currency: 'TRY', points: [{ timestamp: T0 + DAY, price: 500 }, { timestamp: T0 + 2 * DAY, price: 40 }] }]])
    const series = buildPortfolioSeries({ holdings: [coin], valuations, rates: [], priceHistory, from: T0, to: T0 + 2 * DAY, points: 3 })
    expect(series.points.map(point => Math.round(point.valueTry))).toEqual([5000, 5000, 400])
    expect(series.missingCurrencies).toEqual([])
  })

  it('counts a holding only from its first valuation and uses the quantity at each time', () => {
    const coin = holding('Coin')
    const valuations = [valuation(coin.id, 1, 10000, 'TRY', T0 + DAY), valuation(coin.id, 3, 10000, 'TRY', T0 + 2 * DAY)]
    const series = buildPortfolioSeries({ holdings: [coin], valuations, rates: [], from: T0, to: T0 + 2 * DAY, points: 3 })
    expect(series.points.map(point => point.valueTry)).toEqual([0, 100, 300])
    const change = describeChange(series.points)
    expect(change?.start).toBe(100)
    expect(change?.end).toBe(300)
    expect(change?.percent).toBeCloseTo(200)
  })

  it('converts foreign currency with the rate known at each time and flags missing rates', () => {
    const coin = holding('Coin')
    const valuations = [valuation(coin.id, 2, 10000, 'USD', T0)]
    const rates = [usdTry(30, T0), usdTry(40, T0 + DAY)]
    const series = buildPortfolioSeries({ holdings: [coin], valuations, rates, from: T0, to: T0 + DAY, points: 2 })
    expect(series.points.map(point => point.valueTry)).toEqual([6000, 8000])
    const noRate = buildPortfolioSeries({ holdings: [coin], valuations, rates: [], from: T0, to: T0 + DAY, points: 2 })
    expect(noRate.missingCurrencies).toEqual(['USD'])
    expect(noRate.points.every(point => point.valueTry === 0)).toBe(true)
  })

  it('falls back to the earliest rate and marks the series as approximated', () => {
    const coin = holding('Coin')
    const valuations = [valuation(coin.id, 1, 10000, 'USD', T0)]
    const series = buildPortfolioSeries({ holdings: [coin], valuations, rates: [usdTry(30, T0 + DAY)], from: T0, to: T0 + DAY, points: 2 })
    expect(series.fxApproximated).toBe(true)
    expect(series.points[0].valueTry).toBe(3000)
  })

  it('can be limited to one holding and resolves range starts', () => {
    const a = holding('A')
    const b = holding('B')
    const valuations = [valuation(a.id, 1, 1000, 'TRY', T0), valuation(b.id, 1, 2000, 'TRY', T0 - 10 * DAY)]
    const only = buildPortfolioSeries({ holdings: [a, b], valuations, rates: [], from: T0, to: T0 + DAY, points: 2, holdingIds: [a.id] })
    expect(only.points[0].valueTry).toBe(10)
    expect(resolveRangeStart('1w', [a, b], valuations, T0 + 30 * DAY)).toBe(T0 + 23 * DAY)
    expect(resolveRangeStart('all', [a, b], valuations, T0 + 30 * DAY)).toBe(T0 - 10 * DAY)
    expect(resolveRangeStart('all', [a, b], valuations, T0 + 30 * DAY, [a.id])).toBe(T0)
  })
})
