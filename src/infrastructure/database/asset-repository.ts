import type { AssetHolding, AssetValuation } from '../../domain/asset'
import type { FinancialAccount } from '../../domain/account'
import { markDeleted } from '../../domain/record'
import { calculateAssetValue, validateAssetHolding, validateAssetValuation } from '../../domain/asset'
import type { FinancialTransaction } from '../../domain/transaction'
import { validateAssetTradeLedgerPair } from '../../domain/asset-trade'
import { createSyncOutboxEntry } from '../sync/indexeddb-sync-outbox'
import { getDatabase } from './db'

function validateCustodyAccount(holding: AssetHolding, account: FinancialAccount | undefined): void {
  if (!holding.accountId) return
  if (!account || account.deleted_at !== null || account.archivedAt != null || account.type === 'credit') {
    throw new TypeError('Varlığın saklama hesabı etkin ve kredi kartı olmayan bir hesap olmalı.')
  }
  if (account.openingBalance.currency === 'XAU') {
    throw new TypeError('XAU gram altın bakiyesi saklama hesabı olarak kullanılamaz; aynı altını hesap ve portföyde iki kez sayma riski var.')
  }
}

export class IndexedDbAssetRepository {

  /**
   * Commits the principal, optional fee, and resulting quantity snapshot atomically.
   * The supplied valuation must represent the post-trade quantity at the execution price.
   */
  async saveTrade(principal: FinancialTransaction, fee: FinancialTransaction | undefined, valuation: AssetValuation): Promise<void> {
    validateAssetTradeLedgerPair(principal, fee)
    validateAssetValuation(valuation)
    const allocation = principal.assetTradeAllocation!
    if (valuation.holdingId !== allocation.holdingId || valuation.effectiveAt !== principal.occurredAt) {
      throw new TypeError('Varlık işlem değerlemesi aynı varlık ve işlem zamanına ait olmalı.')
    }
    const database = await getDatabase()
    const tx = database.transaction(['accounts', 'transactions', 'assetHoldings', 'assetValuations', 'syncOutbox'], 'readwrite')
    const accounts = tx.objectStore('accounts')
    const transactionStore = tx.objectStore('transactions')
    const holdingStore = tx.objectStore('assetHoldings')
    const valuationStore = tx.objectStore('assetValuations')
    const [account, holding, transactions, valuations, existingPrincipal, existingFee, existingValuation] = await Promise.all([
      accounts.get(principal.accountId),
      holdingStore.get(allocation.holdingId),
      transactionStore.getAll(),
      valuationStore.getAll(),
      transactionStore.get(principal.id),
      fee ? transactionStore.get(fee.id) : Promise.resolve(undefined),
      valuationStore.get(valuation.id)
    ])
    if (!account || account.deleted_at !== null || account.archivedAt != null || account.type === 'credit' ||
        account.openingBalance.currency === 'XAU' || account.openingBalance.currency !== principal.amount.currency) {
      throw new TypeError('Varlık işlemi etkin, kredi kartı olmayan ve aynı para birimindeki bir hesaba bağlanmalı.')
    }
    if (!holding || holding.deleted_at !== null) throw new TypeError('İşlem yapılacak etkin varlık bulunamadı.')
    if (holding.accountId && holding.accountId !== principal.accountId) throw new TypeError('Varlık başka bir hesaba bağlı.')
    if (existingPrincipal || existingFee || existingValuation) throw new TypeError('Varlık işlem kayıt kimliği zaten kullanılıyor.')
    if (transactions.some(row => row.assetTradeAllocation?.tradeId === allocation.tradeId)) {
      throw new TypeError('Bu varlık işlemi daha önce kaydedilmiş.')
    }
    const holdingValuations = valuations.filter(row => row.holdingId === holding.id && row.deleted_at === null)
      .sort((left, right) => right.effectiveAt.localeCompare(left.effectiveAt))
    const latest = holdingValuations[0]
    if (!latest) throw new TypeError('Varlığın başlangıç miktarı/değerlemesi bulunamadı.')
    if (principal.occurredAt < latest.effectiveAt) throw new TypeError('Geçmiş tarihli varlık işlemi mevcut değerleme geçmişini bozacağı için kabul edilmedi.')
        const nextQuantity = allocation.side === 'buy'
      ? latest.quantityScaled + allocation.quantityScaled
      : latest.quantityScaled - allocation.quantityScaled
    if (!Number.isSafeInteger(nextQuantity) || nextQuantity < 0) {
      throw new RangeError('Satış miktarı mevcut varlık miktarını aşamaz.')
    }
    const expectedGross = calculateAssetValue(
      allocation.quantityScaled,
      valuation.unitPrice,
      valuation.unitPriceExtraDigits ?? 0
    )
    if (expectedGross.minorUnits !== allocation.grossMinorUnits || expectedGross.currency !== principal.amount.currency ||
        valuation.quantityScaled !== nextQuantity) {
      throw new TypeError('İşlem fiyatı, anapara ve işlem sonrası varlık miktarı birbiriyle uyuşmuyor.')
    }
    const updatedHolding: AssetHolding = nextQuantity === 0
      ? { ...holding, accountId: principal.accountId, deleted_at: principal.occurredAt, updated_at: principal.updated_at }
      : { ...holding, accountId: principal.accountId, updated_at: principal.updated_at }
    await transactionStore.add(principal)
    if (fee) await transactionStore.add(fee)
    await holdingStore.put(updatedHolding)
    await valuationStore.add(valuation)
    const outbox = tx.objectStore('syncOutbox')
    await outbox.add(createSyncOutboxEntry('transactions', principal, undefined))
    if (fee) await outbox.add(createSyncOutboxEntry('transactions', fee, undefined))
    await outbox.add(createSyncOutboxEntry('assetHoldings', updatedHolding, holding))
    await outbox.add(createSyncOutboxEntry('assetValuations', valuation, undefined))
    await tx.done
  }

  async createWithValuation(holding: AssetHolding, valuation: AssetValuation): Promise<void> {
    validateAssetHolding(holding)
    validateAssetValuation(valuation)
    if (valuation.holdingId !== holding.id || valuation.quantityScaled <= 0) throw new TypeError('İlk fiyat kaydı oluşturulan varlığa ait ve miktarı sıfırdan büyük olmalı.')
    const database = await getDatabase()
    const tx = database.transaction(['accounts', 'assetHoldings', 'assetValuations', 'syncOutbox'], 'readwrite')
    const holdings = tx.objectStore('assetHoldings')
    const custodyAccount = holding.accountId ? await tx.objectStore('accounts').get(holding.accountId) : undefined
    validateCustodyAccount(holding, custodyAccount)
    if (await holdings.get(holding.id)) throw new TypeError('Bu varlık kimliği zaten kullanılıyor.')
    await holdings.add(holding)
    await tx.objectStore('assetValuations').add(valuation)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('assetHoldings', holding, undefined))
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('assetValuations', valuation, undefined))
    await tx.done
  }

  async addValuation(valuation: AssetValuation): Promise<void> {
    validateAssetValuation(valuation)
    if (valuation.quantityScaled <= 0) throw new TypeError('Manuel değerleme miktarı sıfırdan büyük olmalı; sıfır bakiye yalnızca tam satışla oluşur.')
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
    const tx = database.transaction(['accounts', 'assetHoldings', 'syncOutbox'], 'readwrite')
    const store = tx.objectStore('assetHoldings')
    const previous = await store.get(holding.id)
    const custodyAccount = holding.accountId ? await tx.objectStore('accounts').get(holding.accountId) : undefined
    validateCustodyAccount(holding, custodyAccount)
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
