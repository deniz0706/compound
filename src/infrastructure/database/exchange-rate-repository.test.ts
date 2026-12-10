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
  it('upserts a provider observation by currency pair and observation date', async () => {
    const repository = new IndexedDbExchangeRateRepository()
    const importedAt = new Date('2026-12-10T10:00:00.000Z')
    const first = {
      ...newRecordMetadata(importedAt), baseCurrency: 'TRY', quoteCurrency: 'USD',
      rateScaled: 2_800_000, effectiveAt: '2026-12-09T00:00:00.000Z',
      source: 'provider' as const, sourceLabel: 'Frankfurter · ECB referans kuru'
    }
    await repository.saveProviderSnapshot([first], importedAt)
    const second = {
      ...newRecordMetadata(new Date('2026-12-10T11:00:00.000Z')), baseCurrency: 'TRY', quoteCurrency: 'USD',
      rateScaled: 2_810_000, effectiveAt: '2026-12-09T00:00:00.000Z',
      source: 'provider' as const, sourceLabel: 'Frankfurter · ECB referans kuru'
    }
    await repository.saveProviderSnapshot([second], new Date('2026-12-10T11:00:00.000Z'))
    const saved = (await repository.findActive()).filter(rate => rate.source === 'provider')
    expect(saved).toHaveLength(1)
    expect(saved[0].id).toBe(first.id)
    expect(saved[0].rateScaled).toBe(2_810_000)
    expect(saved[0].created_at).toBe(first.created_at)
  })

  it('does not allow manual rows in a provider snapshot batch', async () => {
    const repository = new IndexedDbExchangeRateRepository()
    const manual = {
      ...newRecordMetadata(), baseCurrency: 'TRY', quoteCurrency: 'EUR',
      rateScaled: 2_600_000, effectiveAt: new Date().toISOString(),
      source: 'manual' as const, sourceLabel: 'Manual'
    }
    await expect(repository.saveProviderSnapshot([manual])).rejects.toThrow(TypeError)
  })

})
