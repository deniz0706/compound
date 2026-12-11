import type { AssetHolding, AssetValuation } from '../../domain/asset'
import { validateAssetHolding, validateAssetValuation } from '../../domain/asset'
import { markDeleted } from '../../domain/record'
import { createSyncOutboxEntry } from '../sync/indexeddb-sync-outbox'
import { getDatabase } from './db'

export class IndexedDbAssetRepository {
  async createWithValuation(holding: AssetHolding, valuation: AssetValuation): Promise<void> {
    validateAssetHolding(holding)
    validateAssetValuation(valuation)
    if (valuation.holdingId !== holding.id) throw new TypeError('İlk fiyat kaydı oluşturulan varlığa ait olmalı.')
    const database = await getDatabase()
    const tx = database.transaction(['assetHoldings', 'assetValuations', 'syncOutbox'], 'readwrite')
    const holdings = tx.objectStore('assetHoldings')
    if (await holdings.get(holding.id)) throw new TypeError('Bu varlık kimliği zaten kullanılıyor.')
    await holdings.add(holding)
    await tx.objectStore('assetValuations').add(valuation)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('assetHoldings', holding, undefined))
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('assetValuations', valuation, undefined))
    await tx.done
  }

  async addValuation(valuation: AssetValuation): Promise<void> {
    validateAssetValuation(valuation)
    const database = await getDatabase()
    const tx = database.transaction(['assetHoldings', 'assetValuations', 'syncOutbox'], 'readwrite')
    const holding = await tx.objectStore('assetHoldings').get(valuation.holdingId)
    if (!holding || holding.deleted_at !== null) throw new TypeError('Fiyatı güncellenecek etkin varlık bulunamadı.')
    await tx.objectStore('assetValuations').add(valuation)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('assetValuations', valuation, undefined))
    await tx.done
  }

  async updateHolding(holding: AssetHolding): Promise<void> {
    validateAssetHolding(holding)
    const database = await getDatabase()
    const tx = database.transaction(['assetHoldings', 'syncOutbox'], 'readwrite')
    const store = tx.objectStore('assetHoldings')
    const previous = await store.get(holding.id)
    if (!previous || previous.deleted_at !== null) throw new TypeError('Güncellenecek etkin varlık bulunamadı.')
    await store.put(holding)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('assetHoldings', holding, previous))
    await tx.done
  }

  async archiveHolding(id: string, now = new Date()): Promise<void> {
    const database = await getDatabase()
    const tx = database.transaction(['assetHoldings', 'syncOutbox'], 'readwrite')
    const store = tx.objectStore('assetHoldings')
    const previous = await store.get(id)
    if (!previous || previous.deleted_at !== null) { await tx.done; return }
    const deleted = markDeleted(previous, now)
    await store.put(deleted)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('assetHoldings', deleted, previous, now))
    await tx.done
  }

  async findActive(): Promise<AssetHolding[]> {
    const database = await getDatabase()
    return (await database.getAll('assetHoldings')).filter(item => item.deleted_at === null)
      .sort((a, b) => a.name.localeCompare(b.name, 'tr'))
  }

  async findValuations(): Promise<AssetValuation[]> {
    const database = await getDatabase()
    return (await database.getAll('assetValuations')).filter(item => item.deleted_at === null)
      .sort((a, b) => a.effectiveAt.localeCompare(b.effectiveAt))
  }
}
