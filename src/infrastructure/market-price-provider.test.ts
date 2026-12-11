import { describe, expect, it, vi } from 'vitest'
import { fetchSupportedMarketPrices, marketPriceToMinorUnits, supportedMarketCode } from './market-price-provider'

describe('market price provider', () => {
  it('maps known crypto symbols and ignores unsupported symbols', () => {
    expect(supportedMarketCode('btc')).toBe('BTC')
    expect(supportedMarketCode('THYAO')).toBeNull()
    expect(supportedMarketCode('silver:gram')).toBe('XAG:GRAM')
    expect(supportedMarketCode('Gümüş')).toBe('XAG:GRAM')
    expect(supportedMarketCode('Silver')).toBe('XAG:GRAM')
  })

  it('fetches a TRY crypto quote and preserves provider observation time', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ bitcoin: { try: 3200000, last_updated_at: 1797000000 } }), { status: 200 }))
    const prices = await fetchSupportedMarketPrices(['BTC'], fetcher)
    expect(prices[0].price).toBe(3200000)
    expect(prices[0].currency).toBe('TRY')
    expect(prices[0].source).toBe('CoinGecko')
  })

  it('reads XAUS gold TRY/gram and derives silver TRY/gram from USD/oz and FX', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      xau: { price: 4200, currency: 'TRY', unit: 'gram' },
      silver_usd_oz: 50,
      fx_rate: 40,
      fx_stale: false,
      silver_source: 'xaus.com',
      data_state: { status: 'fresh', as_of: '2026-12-11T10:00:00.000Z' }
    }), { status: 200 }))
    const prices = await fetchSupportedMarketPrices(['GOLD:GRAM:24K', 'XAG:GRAM'], fetcher)
    expect(prices[0].price).toBe(4200)
    expect(prices[1].price).toBeCloseTo(50 * 40 / 31.1034768, 8)
    expect(prices[1].source).toContain('USD/ons → TRY/gram')
    expect(fetcher).toHaveBeenCalledWith(expect.stringContaining('compact=1'), expect.anything())
  })

  it('rejects stale metal quotes and stale FX used for silver conversion', async () => {
    const staleGold = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      xau: { price: 4200 }, silver_usd_oz: 50, fx_rate: 40,
      data_state: { status: 'stale' }
    }), { status: 200 }))
    await expect(fetchSupportedMarketPrices(['GOLD:GRAM:24K'], staleGold)).rejects.toThrow(/güncel olmayan/)

    const staleFx = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      xau: { price: 4200 }, silver_usd_oz: 50, fx_rate: 40, fx_stale: true,
      data_state: { status: 'fresh' }
    }), { status: 200 }))
    await expect(fetchSupportedMarketPrices(['XAG:GRAM'], staleFx)).rejects.toThrow(/döviz kuru güncel değil/)
  })

  it('rejects missing or invalid crypto prices', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ bitcoin: { try: 0 } }), { status: 200 }))
    await expect(fetchSupportedMarketPrices(['BTC'], fetcher)).rejects.toThrow()
  })

  it('converts a TRY unit price to integer kuruş', () => {
    expect(marketPriceToMinorUnits(123.456)).toBe(12346)
  })
})
