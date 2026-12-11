import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { closeDatabaseForTests, getDatabase } from './db'
import { IndexedDbAssetRepository } from './asset-repository'
import { newRecordMetadata } from '../../domain/record'
import type { AssetHolding, AssetValuation } from '../../domain/asset'

const holding: AssetHolding = { ...newRecordMetadata(), id: 'holding-gold', name: 'Gram altın 24 ayar', kind: 'gold', instrumentCode: 'gold:gram:24k', unit: 'gram', purity: '24 ayar', note: null }
const valuation: AssetValuation = { ...newRecordMetadata(), id: 'valuation-gold-1', holdingId: holding.id, quantityScaled: 1_500_000, unitPrice: { minorUnits: 600000, currency: 'TRY' }, effectiveAt: '2026-12-11T10:00:00.000Z', sourceLabel: 'Manuel' }

describe('IndexedDbAssetRepository', () => {
  afterAll(async () => closeDatabaseForTests())
  beforeEach(async () => {
    await closeDatabaseForTests()
    const db = await getDatabase()
    const tx = db.transaction(['assetHoldings', 'assetValuations', 'syncOutbox'], 'readwrite')
    await tx.objectStore('assetHoldings').clear()
    await tx.objectStore('assetValuations').clear()
    await tx.objectStore('syncOutbox').clear()
    await tx.done
  })

  it('creates a holding and its first valuation atomically with sync entries', async () => {
    const repository = new IndexedDbAssetRepository()
    await repository.createWithValuation(holding, valuation)
    const db = await getDatabase()
    expect(await db.get('assetHoldings', holding.id)).toEqual(holding)
    expect(await db.get('assetValuations', valuation.id)).toEqual(valuation)
    expect((await db.getAll('syncOutbox')).map(item => item.recordType).sort()).toEqual(['assetHoldings', 'assetValuations'])
  })

  it('rejects a valuation for a missing holding without persisting it', async () => {
    const repository = new IndexedDbAssetRepository()
    await expect(repository.addValuation({ ...valuation, holdingId: 'missing' })).rejects.toThrow()
    const db = await getDatabase()
    expect(await db.getAll('assetValuations')).toEqual([])
  })

  it('preserves historical valuations when a new snapshot is added', async () => {
    const repository = new IndexedDbAssetRepository()
    await repository.createWithValuation(holding, valuation)
    const second = { ...valuation, id: 'valuation-gold-2', quantityScaled: 2_000_000, unitPrice: { minorUnits: 650000, currency: 'TRY' }, effectiveAt: '2026-12-12T10:00:00.000Z' }
    await repository.addValuation(second)
    expect((await repository.findValuations()).map(item => item.id)).toEqual([valuation.id, second.id])
  })
})
