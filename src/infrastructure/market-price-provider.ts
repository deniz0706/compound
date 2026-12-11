import { GOLD_PRODUCTS, MAX_UNIT_PRICE_EXTRA_DIGITS, goldProductFor } from '../domain/asset'
import { getCurrencyFractionDigits, type CurrencyCode } from '../domain/money'

export interface MarketPrice {
  instrumentCode: string
  price: number
  currency: 'USD' | 'TRY'
  observedAt: string
  source: string
}
export interface CryptoMarketInstrument { id: string; name: string; symbol: string; image: string | null; currentPriceUsd: number; change24hPercent: number | null; marketCapUsd: number | null }
export interface MarketHistoryPoint { timestamp: number; price: number }
export type MarketInstrumentKind = 'gold' | 'silver' | 'crypto'
export interface MarketInstrument {
  kind: MarketInstrumentKind
  /** Value stored as AssetHolding.instrumentCode. */
  code: string
  name: string
  symbol: string
  unit: string
  image: string | null
  priceUsd: number | null
  change24hPercent: number | null
}
export type PriceHistoryRange = '1w' | '1m' | '1y'

const cryptoIds: Record<string, string> = { BTC: 'bitcoin', BITCOIN: 'bitcoin', ETH: 'ethereum', ETHEREUM: 'ethereum', SOL: 'solana', SOLANA: 'solana' }
const SILVER_ALIASES = ['XAG:GRAM', 'SILVER:GRAM', 'SILVER', 'GÜMÜŞ', 'GUMUS', 'GRAM GÜMÜŞ', 'GRAM GUMUS']
const TROY_OUNCE_GRAMS = 31.1034768
const COINGECKO = 'https://api.coingecko.com/api/v3'
const RANGE_DAYS: Record<PriceHistoryRange, number> = { '1w': 7, '1m': 30, '1y': 365 }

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
  // Low-priced tokens are kept: unit prices carry up to 8 extra decimals, so no precision filter is needed.
  return coins.flatMap(coin => { const market = byId.get(coin.id); if (!market || typeof market.current_price !== 'number' || !Number.isFinite(market.current_price) || market.current_price <= 0) return []; return [{ id: coin.id, name: coin.name, symbol: coin.symbol.toUpperCase(), image: market.image ?? coin.large ?? coin.thumb ?? null, currentPriceUsd: market.current_price, change24hPercent: typeof market.price_change_percentage_24h === 'number' ? market.price_change_percentage_24h : null, marketCapUsd: typeof market.market_cap === 'number' ? market.market_cap : null }] })
}

export async function fetchCryptoMarketHistory(instrumentId: string, fetcher: typeof fetch = fetch, days = 7): Promise<MarketHistoryPoint[]> {
  if (!/^[a-z0-9-]{1,100}$/i.test(instrumentId)) throw new TypeError('Kripto enstrüman kimliği geçersiz.')
  if (!Number.isInteger(days) || days < 1 || days > 365) throw new RangeError('Geçmiş fiyat aralığı 1 ile 365 gün arasında olmalı.')
  const response = await fetcher(COINGECKO + '/coins/' + encodeURIComponent(instrumentId) + '/market_chart?vs_currency=usd&days=' + days, { headers: { Accept: 'application/json' } })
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

/** Price history in USD per holding unit (gram, coin or piece). Metal providers only expose about five days. */
export async function fetchInstrumentPriceHistory(instrumentCode: string, range: PriceHistoryRange, fetcher: typeof fetch = fetch): Promise<MarketHistoryPoint[]> {
  const code = supportedMarketCode(instrumentCode)
  if (!code) return []
  if (code.startsWith('CG:') || cryptoIds[code]) {
    const id = code.startsWith('CG:') ? code.slice(3).toLowerCase() : cryptoIds[code]
    return fetchCryptoMarketHistory(id, fetcher, RANGE_DAYS[range])
  }
  if (code === 'XAG:GRAM') return fetchMetalMarketHistory('silver', fetcher)
  const product = goldProductFor(code)
  if (product) {
    const points = await fetchMetalMarketHistory('xau', fetcher)
    const factor = product.grams * product.fineness
    return points.map(point => ({ timestamp: point.timestamp, price: point.price * factor }))
  }
  return []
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
  const goldRequests = codes.filter(code => code === 'XAU:GRAM' || goldProductFor(code) !== null)
  const wantsSilver = codes.some(code => SILVER_ALIASES.includes(code) && (code === 'XAG:GRAM' || code === 'SILVER:GRAM'))
  if (goldRequests.length || wantsSilver) {
    const response = await fetcher('https://xaus.com/api/v1/spot?currency=USD&unit=gram&compact=1', { headers: { Accept: 'application/json' } })
    const payload = await jsonResponse(response, 'Değerli metal fiyat servisi') as { xau?: { price?: unknown }; silver_usd_oz?: unknown; data_state?: { status?: string; as_of?: string } }
    if (payload.data_state?.status && payload.data_state.status !== 'fresh') throw new Error('Değerli metal servisi güncel olmayan veri döndürdü; eski fiyat kullanılmadı.')
    const at = payload.data_state?.as_of && Number.isFinite(Date.parse(payload.data_state.as_of)) ? new Date(payload.data_state.as_of).toISOString() : observedAt.toISOString()
    for (const code of goldRequests) {
      const product = code === 'XAU:GRAM' ? GOLD_PRODUCTS[0] : goldProductFor(code)
      if (!product) continue
      const spot = positivePrice(payload.xau?.price, 'Gram altın')
      const isSpot24k = product.code === 'gold:gram:24k'
      results.push({ instrumentCode: code, price: spot * product.grams * product.fineness, currency: 'USD', observedAt: at, source: isSpot24k ? 'XAUS spot · 24 ayar gram · USD' : 'XAUS spot türevi · ' + product.label + ' · USD (makas ve işçilik hariç)' })
    }
    if (wantsSilver) results.push({ instrumentCode: codes.includes('XAG:GRAM') ? 'XAG:GRAM' : 'SILVER:GRAM', price: positivePrice(payload.silver_usd_oz, 'Gümüş spot') / TROY_OUNCE_GRAMS, currency: 'USD', observedAt: at, source: 'XAUS spot · gram gümüş · USD/ons → USD/gram' })
  }
  return results
}

export function marketPriceToMinorUnits(price: number): number { const minor = Math.round(positivePrice(price, 'Piyasa') * 100); if (minor <= 0) throw new RangeError('Piyasa fiyatı mevcut varlık hassasiyetinin altında.'); if (!Number.isSafeInteger(minor)) throw new RangeError('Piyasa fiyatı güvenli sayı sınırını aşıyor.'); return minor }

/** Stores a market price with at least five significant digits, up to 8 extra decimals beyond the currency minor unit. */
export function marketPriceToUnitPrice(price: number, currency: CurrencyCode = 'USD'): { minorUnits: number; extraDigits: number } {
  const value = positivePrice(price, 'Piyasa')
  const baseDigits = getCurrencyFractionDigits(currency)
  let decimals = baseDigits
  while (decimals < baseDigits + MAX_UNIT_PRICE_EXTRA_DIGITS && value * 10 ** decimals < 10_000) decimals++
  const minorUnits = Math.round(value * 10 ** decimals)
  if (minorUnits <= 0) throw new RangeError('Piyasa fiyatı desteklenen hassasiyetin altında.')
  if (!Number.isSafeInteger(minorUnits)) throw new RangeError('Piyasa fiyatı güvenli sayı sınırını aşıyor.')
  return { minorUnits, extraDigits: decimals - baseDigits }
}

export function supportedMarketCode(instrumentCode: string): string | null {
  const code = instrumentCode.trim().toUpperCase()
  if (cryptoIds[code]) return code
  if (code.startsWith('CG:') && /^[A-Z0-9-]{1,100}$/.test(code.slice(3))) return code
  if (code === 'XAU:GRAM') return 'GOLD:GRAM:24K'
  if (goldProductFor(code)) return code
  if (SILVER_ALIASES.includes(code)) return 'XAG:GRAM'
  return null
}

function normalizeSearchText(value: string): string {
  return value.toLocaleLowerCase('tr-TR').replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c').trim()
}

const metalCatalogue: Array<MarketInstrument & { keywords: string }> = [
  ...GOLD_PRODUCTS.map(product => ({ kind: 'gold' as const, code: product.code, name: product.label, symbol: 'XAU', unit: product.unit, image: null, priceUsd: null, change24hPercent: null, keywords: normalizeSearchText(product.label + ' altin gold xau') })),
  { kind: 'silver' as const, code: 'XAG:GRAM', name: 'Gram gümüş', symbol: 'XAG', unit: 'gram', image: null, priceUsd: null, change24hPercent: null, keywords: 'gram gumus silver xag' }
]

/** Static catalogue of metals that have an automatic price source. */
export function metalInstruments(kind: 'gold' | 'silver'): MarketInstrument[] {
  return metalCatalogue.filter(item => item.kind === kind).map(({ keywords: _keywords, ...item }) => item)
}

/** Searches metals locally and crypto through CoinGecko. Metal prices are fetched after selection. */
export async function searchMarketInstruments(query: string, fetcher: typeof fetch = fetch): Promise<MarketInstrument[]> {
  const term = query.trim(); if (term.length < 2) return []
  const tokens = normalizeSearchText(term).split(/\s+/).filter(Boolean)
  const metals = metalCatalogue.filter(item => tokens.every(token => item.keywords.includes(token))).map(({ keywords: _keywords, ...item }) => item)
  let crypto: CryptoMarketInstrument[] = []
  let cryptoError: unknown = null
  try { crypto = await searchCryptoMarkets(term, fetcher) } catch (error) { cryptoError = error }
  if (cryptoError && metals.length === 0) throw cryptoError
  return [...metals, ...crypto.map(coin => ({ kind: 'crypto' as const, code: 'CG:' + coin.id, name: coin.name, symbol: coin.symbol, unit: 'coin', image: coin.image, priceUsd: coin.currentPriceUsd, change24hPercent: coin.change24hPercent }))]
}
