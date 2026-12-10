import { describe, expect, it, vi } from 'vitest'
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
    const fetcher = vi.fn(async () => new Response(JSON.stringify([
      { date: '2026-12-09', base: 'TRY', quote: 'USD', rate: 0.028 }
    ]), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    const rows = await fetchFrankfurterReferenceRates('TRY', ['TRY', 'USD'], fetcher as typeof fetch)
    expect(rows).toHaveLength(1)
    expect(fetcher.mock.calls[0][0]).toContain('base=TRY')
    expect(fetcher.mock.calls[0][0]).toContain('providers=ECB')

    const failed = vi.fn(async () => new Response('', { status: 503 }))
    await expect(fetchFrankfurterReferenceRates('TRY', ['USD'], failed as typeof fetch)).rejects.toThrow('HTTP 503')
  })
})
