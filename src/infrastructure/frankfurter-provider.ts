import { newRecordMetadata } from '../domain/record'
import { EXCHANGE_RATE_SCALE, type ExchangeRate } from '../domain/exchange-rate'

export interface FrankfurterRateRow {
  date: string
  base: string
  quote: string
  rate: number
}

export function parseFrankfurterRows(
  payload: unknown,
  requestedBase: string,
  requestedQuotes: string[],
  importedAt = new Date()
): ExchangeRate[] {
  if (!Array.isArray(payload)) throw new TypeError('Kur sağlayıcısından beklenmeyen yanıt alındı.')
  const allowed = new Set(requestedQuotes.map(code => code.toUpperCase()))
  const rows = payload as Partial<FrankfurterRateRow>[]
  const parsed: ExchangeRate[] = []
  for (const row of rows) {
    if (typeof row.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
        typeof row.base !== 'string' || typeof row.quote !== 'string' ||
        typeof row.rate !== 'number' || !Number.isFinite(row.rate) || row.rate <= 0) {
      throw new TypeError('Kur sağlayıcısı geçersiz bir kur satırı döndürdü.')
    }
    const baseCurrency = row.base.toUpperCase()
    const quoteCurrency = row.quote.toUpperCase()
    if (baseCurrency !== requestedBase.toUpperCase() || !allowed.has(quoteCurrency)) continue
    const rateScaled = Math.round(row.rate * EXCHANGE_RATE_SCALE)
    if (!Number.isSafeInteger(rateScaled) || rateScaled <= 0) throw new RangeError('Sağlayıcı kuru desteklenen hassasiyetin dışında.')
    parsed.push({
      ...newRecordMetadata(importedAt),
      baseCurrency,
      quoteCurrency,
      rateScaled,
      // Frankfurter supplies a daily observation date, not an intraday timestamp.
      effectiveAt: new Date(row.date + 'T00:00:00.000Z').toISOString(),
      source: 'provider',
      sourceLabel: 'Frankfurter · ECB referans kuru'
    })
  }
  if (parsed.length === 0) throw new Error('Seçilen para birimleri için kullanılabilir kur bulunamadı.')
  return parsed
}

export async function fetchFrankfurterReferenceRates(
  baseCurrency: string,
  quoteCurrencies: string[],
  fetcher: typeof fetch = fetch,
  importedAt = new Date()
): Promise<ExchangeRate[]> {
  const quotes = [...new Set(quoteCurrencies.map(code => code.toUpperCase()))]
    .filter(code => code !== baseCurrency.toUpperCase())
  if (quotes.length === 0) throw new Error('Güncellenecek yabancı para birimi bulunamadı.')
  const params = new URLSearchParams({
    base: baseCurrency.toUpperCase(),
    quotes: quotes.join(','),
    providers: 'ECB'
  })
  const response = await fetcher('https://api.frankfurter.dev/v2/rates?' + params.toString(), {
    headers: { Accept: 'application/json' }
  })
  if (!response.ok) throw new Error('Kur servisi yanıt vermedi (HTTP ' + response.status + ').')
  return parseFrankfurterRows(await response.json(), baseCurrency, quotes, importedAt)
}
