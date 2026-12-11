export interface MarketPrice {
  instrumentCode: string
  price: number
  currency: 'USD' | 'TRY'
  observedAt: string
  source: string
}
export interface CryptoMarketInstrument { id: string; name: string; symbol: string; image: string | null; currentPriceUsd: number; change24hPercent: number | null; marketCapUsd: number | null }
export interface MarketHistoryPoint { timestamp: number; price: number }
const cryptoIds: Record<string, string> = { BTC: 'bitcoin', BITCOIN: 'bitcoin', ETH: 'ethereum', ETHEREUM: 'ethereum', SOL: 'solana', SOLANA: 'solana' }
const TROY_OUNCE_GRAMS = 31.1034768
const COINGECKO = 'https://api.coingecko.com/api/v3'
function positivePrice(value: unknown, label: string): number { if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) throw new TypeError(label + ' fiyatı geçersiz.'); return value }
async function jsonResponse(response: Response, label: string) { if (!response.ok) { if (response.status === 429) throw new Error('Piyasa veri sınırına ulaşıldı. Biraz sonra tekrar dene.'); throw new Error(label + ' yanıt vermedi (HTTP ' + response.status + ').') } return response.json() as Promise<any> }
export async function searchCryptoMarkets(query: string, fetcher: typeof fetch = fetch): Promise<CryptoMarketInstrument[]> {
  const term = query.trim(); if (term.length < 2) return []
  const searchResponse = await fetcher(COINGECKO + '/search?query=' + encodeURIComponent(term), { headers: { Accept: 'application/json' } })
  const search = await jsonResponse(searchResponse, 'CoinGecko arama servisi') as { coins?: Array<{ id: string; name: string; symbol: string; large?: string; thumb?: string }> }
  const coins = (search.coins ?? []).slice(0, 20); if (!coins.length) return []
  const ids = coins.map(coin => coin.id).join(',')
  const marketResponse = await fetcher(COINGECKO + '/coins/markets?vs_currency=usd&ids=' + encodeURIComponent(ids) + '&order=market_cap_desc&per_page=20&page=1&sparkline=false&price_change_percentage=24h', { headers: { Accept: 'application/json' } })
  const markets = await jsonResponse(marketResponse, 'CoinGecko piyasa servisi') as Array<{ id: string; current_price: number | null; price_change_percentage_24h: number | null; market_cap: number | null; image?: string }>
  const byId = new Map(markets.map(item => [item.id, item]))
  return coins.flatMap(coin => { const market = byId.get(coin.id); if (!market || typeof market.current_price !== 'number' || market.current_price <= 0) return []; const centPrice = Math.round(market.current_price * 100) / 100; if (centPrice <= 0 || Math.abs(centPrice - market.current_price) / market.current_price > 0.001) return []; return [{ id: coin.id, name: coin.name, symbol: coin.symbol.toUpperCase(), image: market.image ?? coin.large ?? coin.thumb ?? null, currentPriceUsd: market.current_price, change24hPercent: typeof market.price_change_percentage_24h === 'number' ? market.price_change_percentage_24h : null, marketCapUsd: typeof market.market_cap === 'number' ? market.market_cap : null }] })
}
export async function fetchCryptoMarketHistory(instrumentId: string, fetcher: typeof fetch = fetch): Promise<MarketHistoryPoint[]> {
  if (!/^[a-z0-9-]{1,100}$/i.test(instrumentId)) throw new TypeError('Kripto enstrüman kimliği geçersiz.')
  const response = await fetcher(COINGECKO + '/coins/' + encodeURIComponent(instrumentId) + '/market_chart?vs_currency=usd&days=7', { headers: { Accept: 'application/json' } })
  const payload = await jsonResponse(response, 'CoinGecko geçmiş fiyat servisi') as { prices?: unknown }
  if (!Array.isArray(payload.prices)) throw new TypeError('Kripto geçmiş fiyat verisi geçersiz.')
  return payload.prices.flatMap((point: unknown) => Array.isArray(point) && typeof point[0] === 'number' && typeof point[1] === 'number' && Number.isFinite(point[0]) && Number.isFinite(point[1]) && point[1] > 0 ? [{ timestamp: point[0], price: point[1] }] : [])
}

export async function fetchMetalMarketHistory(symbol: 'xau' | 'silver', fetcher: typeof fetch = fetch): Promise<MarketHistoryPoint[]> {
  const response = await fetcher('https://xaus.com/api/v1/chart?symbol=' + symbol + '&range=5d&interval=1d', { headers: { Accept: 'application/json' } })
  const payload = await jsonResponse(response, 'Değerli metal geçmiş fiyat servisi') as { points?: Array<{ t?: unknown; c?: unknown }>; data_state?: { status?: string; as_of?: string } }
  if (payload.data_state?.status && payload.data_state.status !== 'fresh') throw new Error('Değerli metal geçmiş verisi güncel değil.')
  if (!Array.isArray(payload.points)) throw new TypeError('Değerli metal geçmiş verisi geçersiz.')
  return payload.points.flatMap(point => typeof point.t === 'number' && typeof point.c === 'number' && Number.isFinite(point.t) && point.c > 0 ? [{ timestamp: point.t * 1000, price: point.c / TROY_OUNCE_GRAMS }] : [])
}

export async function fetchSupportedMarketPrices(instrumentCodes: string[], fetcher: typeof fetch = fetch, observedAt = new Date()): Promise<MarketPrice[]> {
  const codes = [...new Set(instrumentCodes.map(code => code.trim().toUpperCase()))], results: MarketPrice[] = []
  const crypto = codes.filter(code => cryptoIds[code] || code.startsWith('CG:'))
  if (crypto.length) {
    const ids = [...new Set(crypto.map(code => code.startsWith('CG:') ? code.slice(3).toLowerCase() : cryptoIds[code]))]
    const response = await fetcher(COINGECKO + '/simple/price?ids=' + ids.map(encodeURIComponent).join(',') + '&vs_currencies=usd&include_last_updated_at=true', { headers: { Accept: 'application/json' } })
    const payload = await jsonResponse(response, 'CoinGecko fiyat servisi') as Record<string, { usd?: unknown; last_updated_at?: unknown }>
    for (const code of crypto) { const id = code.startsWith('CG:') ? code.slice(3).toLowerCase() : cryptoIds[code], row = payload[id]; results.push({ instrumentCode: code, price: positivePrice(row?.usd, code), currency: 'USD', observedAt: typeof row?.last_updated_at === 'number' ? new Date(row.last_updated_at * 1000).toISOString() : observedAt.toISOString(), source: 'CoinGecko · USD' }) }
  }
  const wantsGold = codes.includes('GOLD:GRAM:24K') || codes.includes('XAU:GRAM'), wantsSilver = codes.includes('XAG:GRAM') || codes.includes('SILVER:GRAM')
  if (wantsGold || wantsSilver) {
    const response = await fetcher('https://xaus.com/api/v1/spot?currency=USD&unit=gram&compact=1', { headers: { Accept: 'application/json' } })
    const payload = await jsonResponse(response, 'Değerli metal fiyat servisi') as { xau?: { price?: unknown }; silver_usd_oz?: unknown; data_state?: { status?: string; as_of?: string } }
    if (payload.data_state?.status && payload.data_state.status !== 'fresh') throw new Error('Değerli metal servisi güncel olmayan veri döndürdü; eski fiyat kullanılmadı.')
    const at = payload.data_state?.as_of && Number.isFinite(Date.parse(payload.data_state.as_of)) ? new Date(payload.data_state.as_of).toISOString() : observedAt.toISOString()
    if (wantsGold) results.push({ instrumentCode: codes.includes('GOLD:GRAM:24K') ? 'GOLD:GRAM:24K' : 'XAU:GRAM', price: positivePrice(payload.xau?.price, 'Gram altın'), currency: 'USD', observedAt: at, source: 'XAUS spot · 24 ayar gram · USD' })
    if (wantsSilver) results.push({ instrumentCode: codes.includes('XAG:GRAM') ? 'XAG:GRAM' : 'SILVER:GRAM', price: positivePrice(payload.silver_usd_oz, 'Gümüş spot') / TROY_OUNCE_GRAMS, currency: 'USD', observedAt: at, source: 'XAUS spot · gram gümüş · USD/ons → USD/gram' })
  }
  return results
}
export function marketPriceToMinorUnits(price: number): number { const minor = Math.round(positivePrice(price, 'Piyasa') * 100); if (minor <= 0) throw new RangeError('Piyasa fiyatı mevcut varlık hassasiyetinin altında.'); if (!Number.isSafeInteger(minor)) throw new RangeError('Piyasa fiyatı güvenli sayı sınırını aşıyor.'); return minor }
export function supportedMarketCode(instrumentCode: string): string | null {
  const code = instrumentCode.trim().toUpperCase()
  if (cryptoIds[code]) return code
  if (code.startsWith('CG:') && /^[A-Z0-9-]{1,100}$/.test(code.slice(3))) return code
  if (code === 'GOLD:GRAM:24K' || code === 'XAU:GRAM') return 'GOLD:GRAM:24K'
  if (['XAG:GRAM', 'SILVER:GRAM', 'SILVER', 'GÜMÜŞ', 'GUMUS', 'GRAM GÜMÜŞ', 'GRAM GUMUS'].includes(code)) return 'XAG:GRAM'
  return null
}