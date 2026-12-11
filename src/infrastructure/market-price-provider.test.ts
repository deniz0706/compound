import { describe, expect, it, vi } from 'vitest'
import {
  fetchSupportedMarketPrices, fetchCryptoMarketHistory, fetchInstrumentPriceHistory, fetchMetalMarketHistory, marketPriceToMinorUnits,
  marketPriceToUnitPrice, metalInstruments, searchCryptoMarkets, searchMarketInstruments, supportedMarketCode
} from './market-price-provider'

const freshSpot = { xau: { price: 130 }, silver_usd_oz: 50, silver_source: 'xaus.com', data_state: { status: 'fresh', as_of: '2026-12-11T10:00:00.000Z' } }

describe('market price provider', () => {
  it('maps known crypto symbols and ignores unsupported symbols', () => {
    expect(supportedMarketCode('btc')).toBe('BTC')
    expect(supportedMarketCode('THYAO')).toBeNull()
    expect(supportedMarketCode('silver:gram')).toBe('XAG:GRAM')
    expect(supportedMarketCode('Gümüş')).toBe('XAG:GRAM')
    expect(supportedMarketCode('Silver')).toBe('XAG:GRAM')
  })

  it('supports every gold product and keeps legacy gold aliases', () => {
    expect(supportedMarketCode('gold:quarter:22k')).toBe('GOLD:QUARTER:22K')
    expect(supportedMarketCode('gold:gram:22k')).toBe('GOLD:GRAM:22K')
    expect(supportedMarketCode('XAU:GRAM')).toBe('GOLD:GRAM:24K')
    expect(supportedMarketCode('CG:ripple')).toBe('CG:RIPPLE')
  })

  it('fetches a USD crypto quote and preserves provider observation time', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ bitcoin: { usd: 95000, last_updated_at: 1797000000 } }), { status: 200 }))
    const prices = await fetchSupportedMarketPrices(['BTC'], fetcher)
    expect(prices[0].price).toBe(95000)
    expect(prices[0].currency).toBe('USD')
    expect(prices[0].source).toContain('CoinGecko')
  })

  it('reads XAUS gold and silver spot in USD/gram', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(freshSpot), { status: 200 }))
    const prices = await fetchSupportedMarketPrices(['GOLD:GRAM:24K', 'XAG:GRAM'], fetcher)
    expect(prices[0].price).toBe(130)
    expect(prices[0].currency).toBe('USD')
    expect(prices[1].price).toBeCloseTo(50 / 31.1034768, 8)
    expect(prices[1].currency).toBe('USD')
    expect(prices[1].source).toContain('USD/ons → USD/gram')
    expect(fetcher).toHaveBeenCalledWith(expect.stringContaining('currency=USD'), expect.anything())
  })

  it('derives 22 ayar and coin prices from the 24 ayar gram spot with one request', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(freshSpot), { status: 200 }))
    const prices = await fetchSupportedMarketPrices(['GOLD:GRAM:22K', 'GOLD:QUARTER:22K', 'GOLD:REPUBLIC:22K'], fetcher)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(prices.map(item => item.instrumentCode)).toEqual(['GOLD:GRAM:22K', 'GOLD:QUARTER:22K', 'GOLD:REPUBLIC:22K'])
    expect(prices[0].price).toBeCloseTo(130 * 0.916, 8)
    expect(prices[1].price).toBeCloseTo(130 * 1.75 * 0.916, 8)
    expect(prices[2].price).toBeCloseTo(130 * 7.2 * 0.916, 8)
    expect(prices[1].source).toContain('makas ve işçilik hariç')
  })

  it('rejects stale metal quotes', async () => {
    const staleGold = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      xau: { price: 130 }, silver_usd_oz: 50,
      data_state: { status: 'stale' }
    }), { status: 200 }))
    await expect(fetchSupportedMarketPrices(['GOLD:GRAM:24K'], staleGold)).rejects.toThrow(/güncel olmayan/)

  })

  it('rejects missing or invalid crypto prices', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ bitcoin: { usd: 0 } }), { status: 200 }))
    await expect(fetchSupportedMarketPrices(['BTC'], fetcher)).rejects.toThrow()
  })

  it('searches the CoinGecko catalogue and keeps low-priced tokens', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ coins: [{ id: 'bitcoin', name: 'Bitcoin', symbol: 'btc', large: 'https://img.test/btc.png' }, { id: 'micro-token', name: 'Micro Token', symbol: 'micro' }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([{ id: 'bitcoin', current_price: 95000, price_change_percentage_24h: 2.5, market_cap: 1800000000000, image: 'https://img.test/btc.png' }, { id: 'micro-token', current_price: 0.00001, price_change_percentage_24h: 5, market_cap: 1000000 }]), { status: 200 }))
    const results = await searchCryptoMarkets('bit', fetcher)
    expect(results).toHaveLength(2)
    expect(results[0]).toMatchObject({ id: 'bitcoin', symbol: 'BTC', currentPriceUsd: 95000, change24hPercent: 2.5 })
    expect(results[1]).toMatchObject({ id: 'micro-token', currentPriceUsd: 0.00001 })
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('searches metals locally and crypto remotely in one list', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ coins: [{ id: 'gold-token', name: 'Gold Token', symbol: 'gld' }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([{ id: 'gold-token', current_price: 1.5, price_change_percentage_24h: null, market_cap: null }]), { status: 200 }))
    const results = await searchMarketInstruments('altın', fetcher)
    expect(results.filter(item => item.kind === 'gold')).toHaveLength(6)
    expect(results.at(-1)).toMatchObject({ kind: 'crypto', code: 'CG:gold-token', unit: 'coin' })
    const quarter = await searchMarketInstruments('çeyrek', vi.fn().mockResolvedValue(new Response(JSON.stringify({ coins: [] }), { status: 200 })))
    expect(quarter).toHaveLength(1)
    expect(quarter[0].code).toBe('gold:quarter:22k')
    expect(metalInstruments('silver')).toHaveLength(1)
  })

  it('still lists metals when the crypto service fails', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('{}', { status: 429 }))
    const results = await searchMarketInstruments('gümüş', fetcher)
    expect(results).toHaveLength(1)
    expect(results[0].kind).toBe('silver')
    await expect(searchMarketInstruments('zzzz', fetcher)).rejects.toThrow(/veri sınırı/)
  })

  it('fetches seven-day USD history points', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ prices: [[1796500000000, 90000], [1796586400000, 95000]] }), { status: 200 }))
    const history = await fetchCryptoMarketHistory('bitcoin', fetcher)
    expect(history).toHaveLength(2)
    expect(history[1].price).toBe(95000)
    expect(fetcher).toHaveBeenCalledWith(expect.stringContaining('days=7'), expect.anything())
  })

  it('maps history ranges to CoinGecko day counts', async () => {
    const fetcher = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ prices: [[1796500000000, 90000]] }), { status: 200 }))
    await fetchInstrumentPriceHistory('CG:bitcoin', '1m', fetcher)
    await fetchInstrumentPriceHistory('CG:bitcoin', '1y', fetcher)
    expect(fetcher).toHaveBeenNthCalledWith(1, expect.stringContaining('days=30'), expect.anything())
    expect(fetcher).toHaveBeenNthCalledWith(2, expect.stringContaining('days=365'), expect.anything())
    await expect(fetchCryptoMarketHistory('bitcoin', fetcher, 400)).rejects.toThrow(/365/)
    expect(await fetchInstrumentPriceHistory('THYAO', '1w', fetcher)).toEqual([])
  })

  it('fetches five-day gold history and converts ounce closes to USD per gram', async () => {
    const fetcher = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ symbol: 'xau', points: [{ t: 1796500000, c: 3100 }], data_state: { status: 'fresh' } }), { status: 200 }))
    const points = await fetchMetalMarketHistory('xau', fetcher)
    expect(points[0].price).toBeCloseTo(3100 / 31.1034768, 8)
    expect(fetcher).toHaveBeenCalledWith(expect.stringContaining('range=5d'), expect.anything())
    const quarter = await fetchInstrumentPriceHistory('gold:quarter:22k', '1m', fetcher)
    expect(quarter[0].price).toBeCloseTo((3100 / 31.1034768) * 1.75 * 0.916, 8)
  })

  it('converts a unit price to integer minor units', () => {
    expect(marketPriceToMinorUnits(123.456)).toBe(12346)
    expect(() => marketPriceToMinorUnits(0.001)).toThrow(/hassasiyetinin altında/)
  })

  it('stores prices with enough significant digits instead of rounding to cents', () => {
    expect(marketPriceToUnitPrice(95000)).toEqual({ minorUnits: 9500000, extraDigits: 0 })
    expect(marketPriceToUnitPrice(130)).toEqual({ minorUnits: 13000, extraDigits: 0 })
    expect(marketPriceToUnitPrice(0.5123)).toEqual({ minorUnits: 51230, extraDigits: 3 })
    expect(marketPriceToUnitPrice(0.00001234)).toEqual({ minorUnits: 12340, extraDigits: 7 })
    expect(() => marketPriceToUnitPrice(0)).toThrow()
  })
})
