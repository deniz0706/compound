import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { buildBackupPaymentMigrationPreview, createCompoundBackup, restoreCompoundBackup, validateCompoundBackup } from './backup'
import { closeDatabaseForTests, getDatabase } from './database/db'
import { newRecordMetadata } from '../domain/record'
import { createMoney } from '../domain/money'
import { createInstallmentPlan } from '../domain/installment-plan'
import type { FinancialTransaction } from '../domain/transaction'
import { persistLocalMutation } from './sync/indexeddb-sync-outbox'
import { IndexedDbCardStatementRepository } from './database/card-statement-repository'
import { IndexedDbAccountRepository } from './database/account-repository'

const account = {
  ...newRecordMetadata(),
  name: 'Günlük hesap',
  type: 'bank' as const,
  openingBalance: createMoney(125000, 'TRY'),
  institution: null
}

describe('compound backup', () => {
  afterAll(async () => closeDatabaseForTests())
  beforeEach(async () => {
    await closeDatabaseForTests()
    const db = await getDatabase()
    const tx = db.transaction(['accounts','transactions','budgets','categories','obligations','debts','allocationRules','capitalGoals','recurringTransactions','exchangeRates','assetHoldings','assetValuations','syncOutbox','syncConflicts','categoryRules','cardStatements'], 'readwrite')
    for (const name of ['accounts','transactions','budgets','categories','obligations','debts','allocationRules','capitalGoals','recurringTransactions','exchangeRates','assetHoldings','assetValuations','syncOutbox','syncConflicts','categoryRules','cardStatements'] as const) await tx.objectStore(name).clear()
    await tx.done
  })

  it('exports every store, including an empty store', async () => {
    const db = await getDatabase()
    await db.put('accounts', account)
    const backup = await createCompoundBackup(new Date('2026-12-10T10:00:00.000Z'))
    expect(backup.app).toBe('COMPOUND')
    expect(backup.data.accounts).toEqual([account])
    expect(backup.data.exchangeRates).toEqual([])
    expect(backup.data.assetHoldings).toEqual([])
    expect(backup.data.assetValuations).toEqual([])
    expect(backup.data.syncOutbox).toEqual([])
    expect(backup.data.syncConflicts).toEqual([])
    expect(backup.data.categoryRules).toEqual([])
    expect(backup.data.cardStatements).toEqual([])
    expect(validateCompoundBackup(backup)).toEqual(backup)
  })


  it('previews payment migration from a validated backup without mutating it', async () => {
    const db = await getDatabase()
    await db.put('accounts', account)
    const backup = await createCompoundBackup(new Date('2026-12-12T10:00:00.000Z'))
    backup.data.recurringTransactions.push({
      ...newRecordMetadata(new Date('2026-12-01T00:00:00.000Z')),
      id: 'backup-rent-template', title: 'Kira', kind: 'expense' as const,
      amount: createMoney(100000, 'TRY'), accountId: account.id, categoryId: null,
      frequency: 'once' as const, interval: 1, nextDueOn: '2026-12-15',
      anchorDay: 15, anchorMonth: 12, endDate: null, status: 'active' as const, note: null
    })
    const before = JSON.stringify(backup)
    const report = buildBackupPaymentMigrationPreview(backup, '2026-12-01', '2026-12-31')
    expect(report.candidates).toMatchObject([{
      sourceKey: 'recurring:backup-rent-template:2026-12-15',
      decision: 'safe', title: 'Kira', dueOn: '2026-12-15', amountMinorUnits: 100000
    }])
    expect(JSON.stringify(backup)).toBe(before)
  })

  it('rejects invalid backups before producing a payment migration preview', async () => {
    const backup = await createCompoundBackup()
    backup.data.recurringTransactions.push({ id: 'broken' })
    expect(() => buildBackupPaymentMigrationPreview(backup, '2026-12-01', '2026-12-31')).toThrow()
  })

  it('rejects backups that link portfolio holdings to XAU balance accounts', async () => {
    const db = await getDatabase()
    const goldAccount = {
      ...account, id: 'backup-xau', name: 'Banka gram altın',
      openingBalance: createMoney(2500, 'XAU')
    }
    await db.put('accounts', goldAccount)
    await db.put('assetHoldings', {
      ...newRecordMetadata(), id: 'backup-duplicate-gold', name: 'Gram altın',
      kind: 'gold' as const, instrumentCode: 'gold:gram:24k', unit: 'gram',
      purity: '24 ayar', note: null, accountId: goldAccount.id
    })
    const backup = await createCompoundBackup()
    expect(() => validateCompoundBackup(backup)).toThrow(/XAU/)
  })

  it('rejects a backup containing an asset-trade principal without its declared fee row', async () => {
    const db = await getDatabase()
    const usdAccount = { ...account, id: 'trade-backup-account', openingBalance: createMoney(500000, 'USD') }
    const holding = {
      ...newRecordMetadata(), id: 'trade-backup-holding', name: 'Bitcoin',
      kind: 'crypto' as const, instrumentCode: 'bitcoin', unit: 'BTC', purity: null, note: null
    }
    await db.put('accounts', usdAccount)
    await db.put('assetHoldings', holding)
    const backup = await createCompoundBackup()
    backup.data.transactions.push({
      ...newRecordMetadata(), id: 'trade-backup-principal', kind: 'expense' as const,
      amount: createMoney(300000, 'USD'), title: 'Varlık alımı', categoryId: null,
      accountId: usdAccount.id, destinationAccountId: null,
      occurredAt: '2026-12-11T12:00:00.000Z', note: null,
      assetTradeAllocation: {
        tradeId: 'trade-backup-1', holdingId: holding.id, side: 'buy' as const,
        role: 'principal' as const, quantityScaled: 2_000_000,
        grossMinorUnits: 300000, feeMinorUnits: 500
      }
    })
    expect(() => validateCompoundBackup(backup)).toThrow(/anapara-masraf eşleşmesi bozuk/)
  })

  it('exports and validates actual card statements with their reconciled ledger transfers', async () => {
    const db = await getDatabase()
    const card = {
      ...newRecordMetadata(), id: 'backup-card', name: 'Kart', type: 'credit' as const,
      openingBalance: createMoney(100000, 'TRY'), institution: null,
      statementClosingDay: 15, paymentDueDay: 25, minimumPaymentPercent: 20
    }
    const bank = { ...account, id: 'backup-bank' }
    const transfer = {
      ...newRecordMetadata(), id: 'backup-card-payment', kind: 'transfer' as const,
      amount: createMoney(25000, 'TRY'), title: 'Kart ödemesi', categoryId: null,
      accountId: bank.id, destinationAccountId: card.id,
      occurredAt: '2026-12-20T10:00:00.000Z', note: null
    }
    await db.put('accounts', card)
    await db.put('accounts', bank)
    await db.put('transactions', transfer)
    const installmentPurchase = {
      ...newRecordMetadata(), id: 'backup-installment-purchase', kind: 'expense' as const,
      amount: createMoney(9000, 'TRY'), title: 'Taksitli alışveriş', categoryId: null,
      accountId: card.id, destinationAccountId: null,
      occurredAt: '2026-10-02T10:00:00.000Z', note: null,
      installmentPlan: createInstallmentPlan(9000, 3, '2026-11-01')
    }
    installmentPurchase.installmentPlan.installments[1] = {
      ...installmentPurchase.installmentPlan.installments[1],
      payments: [{ transactionId: transfer.id, amountMinorUnits: 2000, paidAt: transfer.occurredAt }],
      status: 'pending',
      paidAt: null
    }
    await db.put('transactions', installmentPurchase)
    const firstStatement = {
      ...newRecordMetadata(), id: 'backup-card-statement', accountId: card.id, currency: 'TRY' as const,
      closingDate: '2026-12-15', paymentDueDate: '2027-01-05',
      statementBalanceMinorUnits: 80000, actualMinimumPaymentMinorUnits: 16000,
      otherDebtItems: [{ id: 'backup-fee', title: 'Kart aidatı', kind: 'fee' as const, amountMinorUnits: 2500 }],
      payments: [{ transactionId: transfer.id, amountMinorUnits: 10000, paidAt: transfer.occurredAt }]
    }
    const secondStatement = {
      ...newRecordMetadata(), id: 'backup-card-statement-next', accountId: card.id, currency: 'TRY' as const,
      closingDate: '2026-12-16', paymentDueDate: '2027-01-05',
      statementBalanceMinorUnits: 50000, actualMinimumPaymentMinorUnits: 10000,
      payments: [{ transactionId: transfer.id, amountMinorUnits: 15000, paidAt: transfer.occurredAt }]
    }
    const statementRepository = new IndexedDbCardStatementRepository()
    await statementRepository.save(firstStatement)
    await statementRepository.save(secondStatement)
    const backup = await createCompoundBackup()
    expect(validateCompoundBackup(backup).data.cardStatements).toEqual([firstStatement, secondStatement])
    expect((validateCompoundBackup(backup).data.cardStatements[0] as { otherDebtItems?: unknown[] }).otherDebtItems).toEqual(firstStatement.otherDebtItems)
    const validated = validateCompoundBackup(backup)
    const savedPurchase = validated.data.transactions.find(row => (row as FinancialTransaction).id === installmentPurchase.id) as FinancialTransaction
    expect(savedPurchase.installmentPlan?.installments[1].payments).toEqual([{ transactionId: transfer.id, amountMinorUnits: 2000, paidAt: transfer.occurredAt }])
    const invalid = structuredClone(backup)
    const invalidPurchase = invalid.data.transactions.find(row => (row as FinancialTransaction).id === installmentPurchase.id) as FinancialTransaction
    invalidPurchase.installmentPlan!.installments[1].payments = [{ transactionId: transfer.id, amountMinorUnits: 25001, paidAt: transfer.occurredAt }]
    expect(() => validateCompoundBackup(invalid)).toThrow('Installment payments cannot exceed')
  })


  it('preserves tombstoned statement history when a card account is permanently deleted', async () => {
    const db = await getDatabase()
    const card = {
      ...newRecordMetadata(), id: 'deleted-backup-card', name: 'Kapanan kart', type: 'credit' as const,
      openingBalance: createMoney(100000, 'TRY'), institution: null,
      statementClosingDay: 15, paymentDueDay: 25, minimumPaymentPercent: 20
    }
    await db.put('accounts', card)
    await db.put('cardStatements', {
      ...newRecordMetadata(), id: 'deleted-backup-statement', accountId: card.id, currency: 'TRY' as const,
      closingDate: '2026-12-15', paymentDueDate: '2027-01-05',
      statementBalanceMinorUnits: 80000, actualMinimumPaymentMinorUnits: 16000, payments: []
    })
    await new IndexedDbAccountRepository().deletePermanently(card.id)
    const backup = await createCompoundBackup()
    expect(validateCompoundBackup(backup).data.cardStatements[0]).toMatchObject({
      id: 'deleted-backup-statement', deleted_at: expect.any(String)
    })
  })

  it('imports legacy v1 backups without sync metadata or card statements as empty stores', async () => {
    const current = await createCompoundBackup()
    const legacyData = { ...current.data } as Record<string, unknown[]>
    delete legacyData.syncOutbox
    delete legacyData.syncConflicts
    delete legacyData.cardStatements
    const legacy = { ...current, formatVersion: 1, databaseVersion: 9, data: legacyData }
    const validated = validateCompoundBackup(legacy)
    expect(validated.data.syncOutbox).toEqual([])
    expect(validated.data.syncConflicts).toEqual([])
    expect(validated.data.cardStatements).toEqual([])
  })

  it('converts v2 name-based category references and seeds stable system IDs', async () => {
    const current = await createCompoundBackup()
    const legacyData = {
      ...current.data,
      accounts: [account],
      categories: [{
        id: 'legacy-custom-category', name: 'Evcil hayvan', kind: 'expense',
        created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z',
        deleted_at: null, owner_id: null
      }],
      transactions: [{
        ...newRecordMetadata(), kind: 'expense' as const, amount: createMoney(1000, 'TRY'),
        title: 'Mama', categoryId: 'Evcil hayvan', accountId: account.id,
        destinationAccountId: null, occurredAt: '2026-12-10T10:00:00.000Z', note: null
      }, {
        ...newRecordMetadata(), kind: 'expense' as const, amount: createMoney(2000, 'TRY'),
        title: 'Eski kayıt', categoryId: 'Eski etiket', accountId: account.id,
        destinationAccountId: null, occurredAt: '2026-12-10T11:00:00.000Z', note: null
      }]
    }
    const legacy = { ...current, formatVersion: 2, databaseVersion: 10, data: legacyData }
    const validated = validateCompoundBackup(legacy)
    const custom = validated.data.categories.find(row => (row as { name: string }).name === 'Evcil hayvan') as { id: string; color: string; isSystem: boolean }
    expect(custom).toMatchObject({ id: 'legacy-custom-category', color: '#9299A3', isSystem: false })
    expect((validated.data.transactions[0] as { categoryId: string }).categoryId).toBe(custom.id)
    const fallback = validated.data.categories.find(row => (row as { name: string }).name === 'Eski etiket') as { id: string }
    expect((validated.data.transactions[1] as { categoryId: string }).categoryId).toBe(fallback.id)
    expect(validated.data.categories.some(row => (row as { name: string; isSystem: boolean }).name === 'Market' && (row as { isSystem: boolean }).isSystem)).toBe(true)
    expect(validated.formatVersion).toBe(8)
  })


  it('normalizes v7 manual obligations into payment commitments without losing their status', async () => {
    const current = await createCompoundBackup()
    const legacyObligation = {
      ...newRecordMetadata(), id: 'legacy-manual-payment', title: 'Eski kira',
      amount: createMoney(125000, 'TRY'), dueOn: '2026-12-15',
      accountId: null, status: 'paid' as const, note: null
    }
    const legacy = {
      ...current, formatVersion: 7, databaseVersion: 15,
      data: { ...current.data, obligations: [legacyObligation] }
    }
    const validated = validateCompoundBackup(legacy)
    expect(validated.data.obligations[0]).toMatchObject({
      id: legacyObligation.id, status: 'paid',
      origin: { kind: 'manual' }, sourceKey: 'manual:legacy-manual-payment'
    })
  })

  it('rejects malformed and unsupported backups before writing', async () => {
    const db = await getDatabase()
    await db.put('accounts', account)
    const malformed = { app: 'COMPOUND', formatVersion: 99, databaseVersion: 9, exportedAt: new Date().toISOString(), data: {} }
    await expect(restoreCompoundBackup(malformed, 'replace')).rejects.toThrow('Desteklenmeyen')
    expect(await db.getAll('accounts')).toEqual([account])
  })

  it('restores a backup atomically in replace mode', async () => {
    const db = await getDatabase()
    const original = await createCompoundBackup()
    await db.put('accounts', { ...account, id: 'another-account', name: 'Eski hesap' })
    await restoreCompoundBackup(original, 'replace')
    expect(await db.getAll('accounts')).toEqual([])
  })

  it('detects sync outbox collisions by operationId rather than financial record ID', async () => {
    const db = await getDatabase()
    const entry = await persistLocalMutation('accounts', account)
    await db.delete('accounts', account.id)
    const backup = await createCompoundBackup()
    await expect(restoreCompoundBackup(backup, 'merge')).rejects.toThrow('syncOutbox içinde aynı kayıt anahtarı')
    expect(await db.get('syncOutbox', entry.operationId)).toEqual(entry)
  })

  it('merges without overwriting and rejects ID collisions', async () => {
    const db = await getDatabase()
    const backup = await createCompoundBackup()
    await db.put('accounts', account)
    await expect(restoreCompoundBackup({ ...backup, data: { ...backup.data, accounts: [account] } }, 'merge')).rejects.toThrow('aynı kayıt anahtarı')
    expect(await db.getAll('accounts')).toEqual([account])
  })
})
