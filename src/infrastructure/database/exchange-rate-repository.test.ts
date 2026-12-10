import 'fake-indexeddb/auto'
import { afterAll, describe, expect, it } from 'vitest'
import { newRecordMetadata } from '../../domain/record'
import { closeDatabaseForTests } from './db'
import { IndexedDbExchangeRateRepository } from './exchange-rate-repository'

afterAll(async () => { await closeDatabaseForTests() })

describe('IndexedDbExchangeRateRepository', () => {
  it('stores rates and finds the latest applicable snapshot', async () => {
    const repository = new IndexedDbExchangeRateRepository()
    const oldRate = { ...newRecordMetadata(new Date('2026-12-01T00:00:00.000Z')), baseCurrency: 'USD', quoteCurrency: 'TRY', rateScaled: 3_100_000_000, effectiveAt: '2026-12-01T00:00:00.000Z', source: 'manual' as const, sourceLabel: null }
    const newRate = { ...newRecordMetadata(new Date('2026-12-10T00:00:00.000Z')), baseCurrency: 'USD', quoteCurrency: 'TRY', rateScaled: 3_200_000_000, effectiveAt: '2026-12-10T00:00:00.000Z', source: 'manual' as const, sourceLabel: null }
    await repository.save(oldRate)
    await repository.save(newRate)
    expect((await repository.findLatest('USD', 'TRY', new Date('2026-12-05T00:00:00.000Z')))?.id).toBe(oldRate.id)
    expect((await repository.findLatest('USD', 'TRY', new Date('2026-12-11T00:00:00.000Z')))?.id).toBe(newRate.id)
  })
  it('soft-deletes without removing the stored rate', async () => {
    const repository = new IndexedDbExchangeRateRepository()
    const rate = { ...newRecordMetadata(), baseCurrency: 'EUR', quoteCurrency: 'TRY', rateScaled: 3_500_000_000, effectiveAt: new Date().toISOString(), source: 'manual' as const, sourceLabel: null }
    await repository.save(rate)
    await repository.softDelete(rate.id)
    expect((await repository.findActive()).some(item => item.id === rate.id)).toBe(false)
  })
})
