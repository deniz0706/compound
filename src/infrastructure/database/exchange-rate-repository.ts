import type { ExchangeRate } from '../../domain/exchange-rate'
import { validateExchangeRate } from '../../domain/exchange-rate'
import { markDeleted } from '../../domain/record'
import { getDatabase } from './db'

export class IndexedDbExchangeRateRepository {
  async save(rate: ExchangeRate): Promise<void> {
    validateExchangeRate(rate)
    const database = await getDatabase()
    await database.put('exchangeRates', rate)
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
    const rate = await database.get('exchangeRates', id)
    if (!rate || rate.deleted_at !== null) return
    await database.put('exchangeRates', markDeleted(rate, now))
  }
}
