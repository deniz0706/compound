import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { closeDatabaseForTests, getDatabase } from './db'
import { IndexedDbAssetRepository } from './asset-repository'
import { newRecordMetadata } from '../../domain/record'
import type { AssetHolding, AssetValuation } from '../../domain/asset'
import type { FinancialAccount } from '../../domain/account'
import type { FinancialTransaction } from '../../domain/transaction'
import { calculateAccountBalance } from '../../domain/account'
import { getRecognizedTransactionAmountMinorUnits } from '../../domain/transaction'

const holding: AssetHolding = { ...newRecordMetadata(), id: 'holding-gold', name: 'Gram altın 24 ayar', kind: 'gold', instrumentCode: 'gold:gram:24k', unit: 'gram', purity: '24 ayar', note: null }
const account: FinancialAccount = { ...newRecordMetadata(), id: 'cash-trade', name: 'Nakit', type: 'cash', openingBalance: { minorUnits: 1_000_000, currency: 'TRY' }, institution: null }
const valuation: AssetValuation = { ...newRecordMetadata(), id: 'valuation-gold-1', holdingId: holding.id, quantityScaled: 1_500_000, unitPrice: { minorUnits: 600000, currency: 'TRY' }, effectiveAt: '2026-12-11T10:00:00.000Z', sourceLabel: 'Manuel' }

describe('IndexedDbAssetRepository', () => {
  afterAll(async () => closeDatabaseForTests())
  beforeEach(async () => {
    await closeDatabaseForTests()
    const db = await getDatabase()
    const tx = db.transaction(['accounts', 'transactions', 'assetHoldings', 'assetValuations', 'syncOutbox'], 'readwrite')
    await tx.objectStore('accounts').clear()
    await tx.objectStore('transactions').clear()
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

  it('rejects linking a portfolio holding to an XAU balance account', async () => {
    const repository = new IndexedDbAssetRepository()
    const db = await getDatabase()
    const goldAccount: FinancialAccount = { ...account, id: 'bank-gold', name: 'Banka gram altın', openingBalance: { minorUnits: 2500, currency: 'XAU' } }
    await db.add('accounts', goldAccount)
    const duplicatedHolding = { ...holding, accountId: goldAccount.id }
    await expect(repository.createWithValuation(duplicatedHolding, valuation)).rejects.toThrow(/XAU/)
    expect(await db.getAll('assetHoldings')).toEqual([])
    expect(await db.getAll('assetValuations')).toEqual([])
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

  function tradeRows(side: 'buy' | 'sell' = 'buy') {
    const timestamp = '2026-12-11T11:00:00.000Z'
    const allocation = { tradeId: 'trade-gold-1', holdingId: holding.id, side, quantityScaled: 500_000, grossMinorUnits: 300000, feeMinorUnits: 500 }
    const principal: FinancialTransaction = {
      ...newRecordMetadata(), id: 'trade-principal', kind: side === 'buy' ? 'expense' : 'income',
      amount: { minorUnits: 300000, currency: 'TRY' }, title: side === 'buy' ? 'Varlık alımı' : 'Varlık satışı',
      categoryId: null, accountId: account.id, destinationAccountId: null, occurredAt: timestamp, note: null,
      assetTradeAllocation: { ...allocation, role: 'principal' }
    }
    const fee: FinancialTransaction = {
      ...newRecordMetadata(), id: 'trade-fee', kind: 'expense',
      amount: { minorUnits: 500, currency: 'TRY' }, title: 'Varlık işlem masrafı',
      categoryId: null, accountId: account.id, destinationAccountId: null, occurredAt: timestamp, note: null,
      assetTradeAllocation: { ...allocation, role: 'fee' }
    }
    const nextValuation: AssetValuation = {
      ...newRecordMetadata(), id: 'trade-valuation', holdingId: holding.id,
      quantityScaled: side === 'buy' ? 2_000_000 : 1_000_000,
      unitPrice: { minorUnits: 600000, currency: 'TRY' }, effectiveAt: timestamp, sourceLabel: 'İşlem'
    }
    return { principal, fee, nextValuation }
  }

  it('commits principal, fee, holding quantity, valuation and sync outbox atomically', async () => {
    const repository = new IndexedDbAssetRepository()
    await repository.createWithValuation(holding, valuation)
    const db = await getDatabase()
    await db.add('accounts', account)
    const { principal, fee, nextValuation } = tradeRows()
    await repository.saveTrade(principal, fee, nextValuation)
    expect(await db.get('transactions', principal.id)).toEqual(principal)
    expect(await db.get('transactions', fee.id)).toEqual(fee)
    expect((await db.get('assetValuations', nextValuation.id))?.quantityScaled).toBe(2_000_000)
    expect((await db.get('assetHoldings', holding.id))?.accountId).toBe(account.id)
    expect((await db.getAll('syncOutbox')).filter(row => row.recordType === 'transactions')).toHaveLength(2)
    expect(calculateAccountBalance(account, [principal, fee])).toBe(699500)
    expect(getRecognizedTransactionAmountMinorUnits(principal)).toBe(0)
    expect(getRecognizedTransactionAmountMinorUnits(fee)).toBe(500)
  })

  it('allows trading from a cash account in a different currency than the prior valuation', async () => {
    const repository = new IndexedDbAssetRepository()
    await repository.createWithValuation(holding, { ...valuation, unitPrice: { minorUnits: 40000, currency: 'USD' } })
    const db = await getDatabase()
    await db.add('accounts', account)
    const rows = tradeRows('buy')
    await expect(repository.saveTrade(rows.principal, rows.fee, rows.nextValuation)).resolves.toBeUndefined()
    expect((await db.getAll('assetValuations')).map(item => item.unitPrice.currency).sort()).toEqual(['TRY', 'USD'])
  })

  it('closes a position atomically when the final units are sold', async () => {
    const repository = new IndexedDbAssetRepository()
    await repository.createWithValuation(holding, valuation)
    const db = await getDatabase()
    await db.add('accounts', account)
    const rows = tradeRows('sell')
    const allocation = { ...rows.principal.assetTradeAllocation!, quantityScaled: 1_500_000, grossMinorUnits: 900000 }
    const principal = { ...rows.principal, amount: { minorUnits: 900000, currency: 'TRY' as const }, assetTradeAllocation: allocation }
    const fee = { ...rows.fee, assetTradeAllocation: { ...allocation, role: 'fee' as const } }
    const closedValuation = { ...rows.nextValuation, quantityScaled: 0 }
    await repository.saveTrade(principal, fee, closedValuation)
    const closed = await db.get('assetHoldings', holding.id)
    expect(closed?.deleted_at).toBe(principal.occurredAt)
    expect((await db.get('assetValuations', closedValuation.id))?.quantityScaled).toBe(0)
    expect(calculateAccountBalance(account, [principal, fee])).toBe(1_899_500)
  })

  it('rejects duplicate trade IDs without creating additional records', async () => {
    const repository = new IndexedDbAssetRepository()
    await repository.createWithValuation(holding, valuation)
    const db = await getDatabase()
    await db.add('accounts', account)
    const rows = tradeRows()
    await repository.saveTrade(rows.principal, rows.fee, rows.nextValuation)
    await expect(repository.saveTrade({ ...rows.principal, id: 'principal-retry' }, { ...rows.fee, id: 'fee-retry' }, { ...rows.nextValuation, id: 'valuation-retry' })).rejects.toThrow()
    expect((await db.getAll('transactions')).filter(row => row.assetTradeAllocation?.tradeId === 'trade-gold-1')).toHaveLength(2)
  })

  it('rejects a mismatched fee pair before persisting any part of the trade', async () => {
    const repository = new IndexedDbAssetRepository()
    await repository.createWithValuation(holding, valuation)
    const db = await getDatabase()
    await db.add('accounts', account)
    const rows = tradeRows()
    await expect(repository.saveTrade(rows.principal, { ...rows.fee, accountId: 'another-account' }, rows.nextValuation)).rejects.toThrow()
    expect(await db.getAll('transactions')).toEqual([])
    expect(await db.get('assetValuations', rows.nextValuation.id)).toBeUndefined()
  })

  it('rejects selling more units than are held without partial writes', async () => {
    const repository = new IndexedDbAssetRepository()
    await repository.createWithValuation(holding, valuation)
    const db = await getDatabase()
    await db.add('accounts', account)
    const rows = tradeRows('sell')
    const oversized = { ...rows.principal, assetTradeAllocation: { ...rows.principal.assetTradeAllocation!, quantityScaled: 2_000_000 } }
    await expect(repository.saveTrade(oversized, { ...rows.fee, assetTradeAllocation: { ...rows.fee.assetTradeAllocation!, quantityScaled: 2_000_000 } }, { ...rows.nextValuation, quantityScaled: 0 })).rejects.toThrow()
    expect(await db.getAll('transactions')).toEqual([])
    expect((await db.getAll('assetValuations'))).toHaveLength(1)
  })

})
