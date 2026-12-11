import { describe, expect, it, vi } from 'vitest'
import { fetchSupportedMarketPrices, fetchCryptoMarketHistory, fetchMetalMarketHistory, searchCryptoMarkets, marketPriceToMinorUnits, supportedMarketCode } from './market-price-provider'

describe('market price provider', () => {
  it('maps known crypto symbols and ignores unsupported symbols', () => {
    expect(supportedMarketCode('btc')).toBe('BTC')
    expect(supportedMarketCode('THYAO')).toBeNull()
    expect(supportedMarketCode('silver:gram')).toBe('XAG:GRAM')
    expect(supportedMarketCode('Gümüş')).toBe('XAG:GRAM')
    expect(supportedMarketCode('Silver')).toBe('XAG:GRAM')
  })

  it('fetches a USD crypto quote and preserves provider observation time', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ bitcoin: { usd: 95000, last_updated_at: 1797000000 } }), { status: 200 }))
    const prices = await fetchSupportedMarketPrices(['BTC'], fetcher)
    expect(prices[0].price).toBe(95000)
    expect(prices[0].currency).toBe('USD')
    expect(prices[0].source).toContain('CoinGecko')
  })

  it('reads XAUS gold and silver spot in USD/gram', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      xau: { price: 130 },
      silver_usd_oz: 50,
      silver_source: 'xaus.com',
      data_state: { status: 'fresh', as_of: '2026-12-11T10:00:00.000Z' }
    }), { status: 200 }))
    const prices = await fetchSupportedMarketPrices(['GOLD:GRAM:24K', 'XAG:GRAM'], fetcher)
    expect(prices[0].price).toBe(130)
    expect(prices[0].currency).toBe('USD')
    expect(prices[1].price).toBeCloseTo(50 / 31.1034768, 8)
    expect(prices[1].currency).toBe('USD')
    expect(prices[1].source).toContain('USD/ons → USD/gram')
    expect(fetcher).toHaveBeenCalledWith(expect.stringContaining('currency=USD'), expect.anything())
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

  it('searches the CoinGecko catalogue and returns USD market identity and 24h change', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ coins: [{ id: 'bitcoin', name: 'Bitcoin', symbol: 'btc', large: 'https://img.test/btc.png' }, { id: 'micro-token', name: 'Micro Token', symbol: 'micro' }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([{ id: 'bitcoin', current_price: 95000, price_change_percentage_24h: 2.5, market_cap: 1800000000000, image: 'https://img.test/btc.png' }, { id: 'micro-token', current_price: 0.00001, price_change_percentage_24h: 5, market_cap: 1000000 }]), { status: 200 }))
    const results = await searchCryptoMarkets('bit', fetcher)
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ id: 'bitcoin', symbol: 'BTC', currentPriceUsd: 95000, change24hPercent: 2.5 })
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('fetches seven-day USD history points', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ prices: [[1796500000000, 90000], [1796586400000, 95000]] }), { status: 200 }))
    const history = await fetchCryptoMarketHistory('bitcoin', fetcher)
    expect(history).toHaveLength(2)
    expect(history[1].price).toBe(95000)
    expect(fetcher).toHaveBeenCalledWith(expect.stringContaining('days=7'), expect.anything())
  })

  it('fetches five-day gold history and converts ounce closes to USD per gram', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ symbol: 'xau', points: [{ t: 1796500000, c: 3100 }], data_state: { status: 'fresh' } }), { status: 200 }))
    const points = await fetchMetalMarketHistory('xau', fetcher)
    expect(points[0].price).toBeCloseTo(3100 / 31.1034768, 8)
    expect(fetcher).toHaveBeenCalledWith(expect.stringContaining('range=5d'), expect.anything())
  })

  it('converts a unit price to integer minor units', () => {
    expect(marketPriceToMinorUnits(123.456)).toBe(12346)
    expect(() => marketPriceToMinorUnits(0.001)).toThrow(/hassasiyetinin altında/)
  })
})
