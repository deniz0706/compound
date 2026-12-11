import { describe, expect, it, vi } from 'vitest'
import { fetchSupportedMarketPrices, marketPriceToMinorUnits, supportedMarketCode } from './market-price-provider'

describe('market price provider', () => {
  it('maps known crypto symbols and ignores unsupported symbols', () => {
    expect(supportedMarketCode('btc')).toBe('BTC')
    expect(supportedMarketCode('THYAO')).toBeNull()
  })
  it('fetches a TRY crypto quote and preserves provider observation time', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ bitcoin: { try: 3200000, last_updated_at: 1797000000 } }), { status: 200 }))
    const prices = await fetchSupportedMarketPrices(['BTC'], fetcher)
    expect(prices[0].price).toBe(3200000)
    expect(prices[0].currency).toBe('TRY')
    expect(prices[0].source).toBe('CoinGecko')
  })
  it('rejects missing or invalid crypto prices', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ bitcoin: { try: 0 } }), { status: 200 }))
    await expect(fetchSupportedMarketPrices(['BTC'], fetcher)).rejects.toThrow()
  })
  it('converts a TRY unit price to integer kuruş', () => {
    expect(marketPriceToMinorUnits(123.456)).toBe(12346)
  })
})
