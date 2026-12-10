import type { ExchangeRate } from '../../domain/exchange-rate'
import { validateExchangeRate } from '../../domain/exchange-rate'
import { markDeleted } from '../../domain/record'
import { createSyncOutboxEntry, persistLocalMutation } from '../sync/indexeddb-sync-outbox'
import { getDatabase } from './db'

export class IndexedDbExchangeRateRepository {
  async save(rate: ExchangeRate): Promise<void> {
    validateExchangeRate(rate)
    const database = await getDatabase()
    await persistLocalMutation('exchangeRates', rate)
  }

  async saveProviderSnapshot(rates: ExchangeRate[], now = new Date()): Promise<void> {
    for (const rate of rates) {
      validateExchangeRate(rate)
      if (rate.source !== 'provider') throw new TypeError('Provider snapshots may contain only provider rates.')
    }
    const database = await getDatabase()
    const transaction = database.transaction(['exchangeRates', 'syncOutbox'], 'readwrite')
    const store = transaction.objectStore('exchangeRates')
    const outbox = transaction.objectStore('syncOutbox')
    const existing = await store.getAll()
    for (const incoming of rates) {
      const prior = existing.find(rate => rate.deleted_at === null && rate.source === 'provider' &&
        rate.baseCurrency === incoming.baseCurrency && rate.quoteCurrency === incoming.quoteCurrency &&
        rate.effectiveAt === incoming.effectiveAt)
      const saved = prior ? {
        ...incoming,
        id: prior.id,
        created_at: prior.created_at,
        updated_at: now.toISOString(),
        deleted_at: null,
        owner_id: prior.owner_id
      } : incoming
      await store.put(saved)
      await outbox.add(createSyncOutboxEntry('exchangeRates', saved, prior, now))
    }
    await transaction.done
  }

  async findActive(): Promise<ExchangeRate[]> {
    const database = await getDatabase()
    return (await database.getAll('exchangeRates'))
      .filter(rate => rate.deleted_at === null)
      .sort((a, b) => b.effectiveAt.localeCompare(a.effectiveAt))
  }

  async findLatest(baseCurrency: string, quoteCurrency: string, atOrBefore = new Date()): Promise<ExchangeRate | undefined> {
    const cutoff = atOrBefore.toISOString()
    return (await this.findActive()).find(rate =>
      rate.baseCurrency === baseCurrency && rate.quoteCurrency === quoteCurrency && rate.effectiveAt <= cutoff
    )
  }

  async softDelete(id: string, now = new Date()): Promise<void> {
    const database = await getDatabase()
    const tx = database.transaction(['exchangeRates', 'syncOutbox'], 'readwrite')
    const store = tx.objectStore('exchangeRates')
    const rate = await store.get(id)
    if (!rate || rate.deleted_at !== null) { await tx.done; return }
    const deleted = markDeleted(rate, now)
    await store.put(deleted)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('exchangeRates', deleted, rate, now))
    await tx.done
  }
}
