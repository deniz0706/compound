import { describe, expect, it } from 'vitest'
import { fetchFrankfurterReferenceRates, parseFrankfurterRows } from './frankfurter-provider'

describe('parseFrankfurterRows', () => {
  it('creates dated provider snapshots from valid ECB rows', () => {
    const rows = parseFrankfurterRows([
      { date: '2026-12-09', base: 'TRY', quote: 'USD', rate: 0.028 },
      { date: '2026-12-09', base: 'TRY', quote: 'EUR', rate: 0.026 }
    ], 'TRY', ['USD', 'EUR'], new Date('2026-12-10T10:00:00.000Z'))
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({
      baseCurrency: 'TRY', quoteCurrency: 'USD', rateScaled: 2_800_000,
      effectiveAt: '2026-12-09T00:00:00.000Z',
      source: 'provider', sourceLabel: 'Frankfurter · ECB referans kuru'
    })
  })

  it('rejects malformed payloads and invalid rates', () => {
    expect(() => parseFrankfurterRows({}, 'TRY', ['USD'])).toThrow(TypeError)
    expect(() => parseFrankfurterRows([{ date: '2026-12-09', base: 'TRY', quote: 'USD', rate: 0 }], 'TRY', ['USD'])).toThrow(TypeError)
  })

  it('fetches only requested quotes and reports HTTP failures', async () => {
    let requestedUrl = ''
    const fetcher: typeof fetch = async input => {
      requestedUrl = String(input)
      return new Response(JSON.stringify([
        { date: '2026-12-09', base: 'TRY', quote: 'USD', rate: 0.028 }
      ]), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
    const rows = await fetchFrankfurterReferenceRates('TRY', ['TRY', 'USD'], fetcher)
    expect(rows).toHaveLength(1)
    expect(requestedUrl).toContain('base=TRY')
    expect(requestedUrl).toContain('providers=ECB')

    const failed: typeof fetch = async () => new Response('', { status: 503 })
    await expect(fetchFrankfurterReferenceRates('TRY', ['USD'], failed)).rejects.toThrow('HTTP 503')
  })
})
