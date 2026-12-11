export interface MarketPrice {
  instrumentCode: string
  price: number
  currency: 'TRY'
  observedAt: string
  source: string
}

const cryptoIds: Record<string, string> = { BTC: 'bitcoin', BITCOIN: 'bitcoin', ETH: 'ethereum', ETHEREUM: 'ethereum', SOL: 'solana', SOLANA: 'solana' }
const TROY_OUNCE_GRAMS = 31.1034768

function positivePrice(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) throw new TypeError(label + ' fiyatı geçersiz.')
  return value
}

export async function fetchSupportedMarketPrices(
  instrumentCodes: string[],
  fetcher: typeof fetch = fetch,
  observedAt = new Date()
): Promise<MarketPrice[]> {
  const codes = [...new Set(instrumentCodes.map(code => code.trim().toUpperCase()))]
  const results: MarketPrice[] = []
  const crypto = codes.filter(code => cryptoIds[code])
  if (crypto.length) {
    const ids = [...new Set(crypto.map(code => cryptoIds[code]))]
    const response = await fetcher('https://api.coingecko.com/api/v3/simple/price?ids=' + ids.join(',') + '&vs_currencies=try&include_last_updated_at=true', { headers: { Accept: 'application/json' } })
    if (!response.ok) throw new Error('Kripto fiyat servisi yanıt vermedi (HTTP ' + response.status + ').')
    const payload = await response.json() as Record<string, { try?: unknown; last_updated_at?: unknown }>
    for (const code of crypto) {
      const row = payload[cryptoIds[code]]
      results.push({ instrumentCode: code, price: positivePrice(row?.try, code), currency: 'TRY', observedAt: typeof row?.last_updated_at === 'number' ? new Date(row.last_updated_at * 1000).toISOString() : observedAt.toISOString(), source: 'CoinGecko' })
    }
  }

  const wantsGold = codes.includes('GOLD:GRAM:24K') || codes.includes('XAU:GRAM')
  const wantsSilver = codes.includes('XAG:GRAM') || codes.includes('SILVER:GRAM')
  if (wantsGold || wantsSilver) {
    const response = await fetcher('https://xaus.com/api/v1/spot?currency=TRY&unit=gram&compact=1', { headers: { Accept: 'application/json' } })
    if (!response.ok) throw new Error('Değerli metal fiyat servisi yanıt vermedi (HTTP ' + response.status + ').')
    const payload = await response.json() as {
      xau?: { price?: unknown }
      silver_usd_oz?: unknown
      fx_rate?: unknown
      fx_stale?: boolean
      silver_source?: string
      data_state?: { status?: string; as_of?: string }
    }
    if (payload.data_state?.status && payload.data_state.status !== 'fresh') throw new Error('Değerli metal servisi güncel olmayan veri döndürdü; eski fiyat kullanılmadı.')
    const at = payload.data_state?.as_of && Number.isFinite(Date.parse(payload.data_state.as_of)) ? new Date(payload.data_state.as_of).toISOString() : observedAt.toISOString()
    if (wantsGold) results.push({ instrumentCode: codes.includes('GOLD:GRAM:24K') ? 'GOLD:GRAM:24K' : 'XAU:GRAM', price: positivePrice(payload.xau?.price, 'Gram altın'), currency: 'TRY', observedAt: at, source: 'XAUS spot · 24 ayar gram' })
    if (wantsSilver) {
      if (payload.fx_stale === true) throw new Error('Gümüş fiyatını TRY\'ye çevirmek için kullanılan döviz kuru güncel değil; eski fiyat kullanılmadı.')
      if (payload.silver_source === 'unavailable') throw new Error('XAUS gümüş spot fiyatı şu anda kullanılamıyor.')
      const silverUsdPerOunce = positivePrice(payload.silver_usd_oz, 'Gümüş spot')
      const tryPerUsd = positivePrice(payload.fx_rate, 'USD/TRY dönüşüm')
      const silverTryPerGram = silverUsdPerOunce * tryPerUsd / TROY_OUNCE_GRAMS
      results.push({ instrumentCode: codes.includes('XAG:GRAM') ? 'XAG:GRAM' : 'SILVER:GRAM', price: positivePrice(silverTryPerGram, 'Gram gümüş'), currency: 'TRY', observedAt: at, source: 'XAUS spot · gram gümüş (USD/ons → TRY/gram)' })
    }
  }
  return results
}

export function marketPriceToMinorUnits(price: number): number {
  const minor = Math.round(positivePrice(price, 'Piyasa') * 100)
  if (!Number.isSafeInteger(minor)) throw new RangeError('Piyasa fiyatı güvenli sayı sınırını aşıyor.')
  return minor
}

export function supportedMarketCode(instrumentCode: string): string | null {
  const code = instrumentCode.trim().toUpperCase()
  if (cryptoIds[code]) return code
  if (code === 'GOLD:GRAM:24K' || code === 'XAU:GRAM') return 'GOLD:GRAM:24K'
  if (['XAG:GRAM', 'SILVER:GRAM', 'SILVER', 'GÜMÜŞ', 'GUMUS', 'GRAM GÜMÜŞ', 'GRAM GUMUS'].includes(code)) return 'XAG:GRAM'
  return null
}
