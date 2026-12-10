import type { CardStatementRecord } from '../../domain/card-statement-record'
import { validateCardStatementRecord } from '../../domain/card-statement-record'
import type { FinancialTransaction } from '../../domain/transaction'
import { createSyncOutboxEntry } from '../sync/indexeddb-sync-outbox'
import { getDatabase } from './db'
import { localDateString } from '../../domain/date'

export class IndexedDbCardStatementRepository {
  async findByAccount(accountId: string): Promise<CardStatementRecord[]> {
    const database = await getDatabase()
    return (await database.getAllFromIndex('cardStatements', 'by-account', accountId))
      .filter(item => item.deleted_at === null)
      .sort((a, b) => b.closingDate.localeCompare(a.closingDate))
  }

  async findAll(): Promise<CardStatementRecord[]> {
    const database = await getDatabase()
    return (await database.getAll('cardStatements')).filter(item => item.deleted_at === null)
  }

  async save(statement: CardStatementRecord): Promise<void> {
    validateCardStatementRecord(statement)
    const database = await getDatabase()
    const tx = database.transaction(['accounts', 'transactions', 'cardStatements', 'syncOutbox'], 'readwrite')
    const account = await tx.objectStore('accounts').get(statement.accountId)
    if (!account || account.deleted_at !== null || account.type !== 'credit') {
      throw new TypeError('Ekstre yalnızca etkin bir kredi kartı hesabına kaydedilebilir.')
    }
    if (account.openingBalance.currency !== statement.currency) throw new TypeError('Ekstre ve kart hesabının para birimi eşleşmiyor.')
    const statements = tx.objectStore('cardStatements')
    const all = await statements.getAll()
    const duplicate = all.find(item => item.deleted_at === null && item.accountId === statement.accountId && item.closingDate === statement.closingDate && item.id !== statement.id)
    if (duplicate) throw new TypeError('Bu kart ve ekstre kesim tarihi için kayıt zaten var.')
    const transactionStore = tx.objectStore('transactions')
    for (const payment of statement.payments) {
      const ledger = await transactionStore.get(payment.transactionId)
      const source = ledger ? await tx.objectStore('accounts').get(ledger.accountId) : undefined
      if (!ledger || ledger.deleted_at !== null || ledger.kind !== 'transfer' || !source || source.deleted_at !== null || source.archivedAt != null || source.type === 'credit' ||
          ledger.destinationAccountId !== statement.accountId || ledger.amount.currency !== statement.currency ||
          payment.amountMinorUnits > ledger.amount.minorUnits || ledger.occurredAt !== payment.paidAt ||
          localDateString(new Date(ledger.occurredAt)) < statement.closingDate) {
        throw new TypeError('Ekstre ödemesi, aynı karta yapılmış geçerli bir geri ödeme transferi olmalı.')
      }
      const allocatedElsewhere = all.filter(item => item.deleted_at === null && item.id !== statement.id)
        .flatMap(item => item.payments).filter(item => item.transactionId === payment.transactionId)
        .reduce((sum, item) => sum + item.amountMinorUnits, 0)
      if (allocatedElsewhere + payment.amountMinorUnits > ledger.amount.minorUnits) {
        throw new TypeError('Aynı geri ödeme transferinin toplam mutabakatı transfer tutarını aşamaz.')
      }
    }
    const previous = await statements.get(statement.id)
    const entry = createSyncOutboxEntry('cardStatements', statement, previous)
    await statements.put(statement)
    await tx.objectStore('syncOutbox').add(entry)
    await tx.done
  }

  async reconcilePayment(statementId: string, payment: FinancialTransaction, amountMinorUnits = payment.amount.minorUnits): Promise<void> {
    if (payment.kind !== 'transfer' || !payment.destinationAccountId) throw new TypeError('Mutabakat için karta yapılmış bir geri ödeme transferi seç.')
    if (payment.deleted_at !== null) throw new TypeError('Silinmiş bir işlem ekstreyle mutabık kılınamaz.')
    const paidAt = new Date(payment.occurredAt)
    if (!Number.isFinite(paidAt.getTime())) throw new TypeError('Geri ödeme tarihi geçersiz.')

    const database = await getDatabase()
    const tx = database.transaction(['accounts', 'transactions', 'cardStatements', 'syncOutbox'], 'readwrite')
    const statements = tx.objectStore('cardStatements')
    const statement = await statements.get(statementId)
    if (!statement || statement.deleted_at !== null) throw new TypeError('Ekstre kaydı bulunamadı.')
    const card = await tx.objectStore('accounts').get(statement.accountId)
    const source = await tx.objectStore('accounts').get(payment.accountId)
    const destination = await tx.objectStore('accounts').get(payment.destinationAccountId)
    const ledgerPayment = await tx.objectStore('transactions').get(payment.id)
    if (!card || card.type !== 'credit' || card.deleted_at !== null || card.openingBalance.currency !== statement.currency) {
      throw new TypeError('Ekstreye bağlı kart hesabı artık geçerli değil.')
    }
    if (!source || source.deleted_at !== null || source.archivedAt != null || source.type === 'credit' || source.openingBalance.currency !== statement.currency || !destination ||
        destination.id !== card.id || destination.type !== 'credit' || destination.deleted_at !== null) {
      throw new TypeError('Geri ödeme, bu karta yapılmış etkin bir hesap transferi olmalı.')
    }
    if (!ledgerPayment || ledgerPayment.deleted_at !== null || ledgerPayment.kind !== 'transfer' ||
        ledgerPayment.destinationAccountId !== card.id || ledgerPayment.accountId !== source.id ||
        ledgerPayment.amount.minorUnits !== payment.amount.minorUnits ||
        ledgerPayment.amount.currency !== statement.currency || ledgerPayment.occurredAt !== payment.occurredAt) {
      throw new TypeError('Seçilen geri ödeme işlemi defterde doğrulanamadı.')
    }
    if (payment.amount.currency !== statement.currency || !Number.isSafeInteger(amountMinorUnits) || amountMinorUnits <= 0 || amountMinorUnits > payment.amount.minorUnits) {
      throw new TypeError('Mutabakat tutarı geri ödeme para birimiyle eşleşmeli ve sıfırdan büyük olmalı; transfer tutarını aşamaz.')
    }
    if (localDateString(paidAt) < statement.closingDate) throw new TypeError('Ekstre kesim tarihinden önceki geri ödeme bu ekstreyle eşleştirilemez.')
    const allStatements = await statements.getAll()
    const alreadyAllocated = allStatements.filter(item => item.deleted_at === null).flatMap(item => item.payments)
      .filter(row => row.transactionId === payment.id).reduce((sum, row) => sum + row.amountMinorUnits, 0)
    if (alreadyAllocated + amountMinorUnits > payment.amount.minorUnits) {
      throw new TypeError('Bu geri ödemenin kullanılabilir tutarı aşılıyor; aynı transferin kalan kısmını kullanabilirsin.')
    }
    const paid = statement.payments.reduce((sum, row) => sum + row.amountMinorUnits, 0)
    if (paid + amountMinorUnits > statement.statementBalanceMinorUnits) {
      throw new TypeError('Geri ödeme tutarı ekstrede kalan borcu aşıyor. Kısmi ödeme kaydı henüz desteklenmiyor.')
    }
    const existingPayment = statement.payments.find(row => row.transactionId === payment.id)
    const updatedPayments = existingPayment
      ? statement.payments.map(row => row.transactionId === payment.id
        ? { ...row, amountMinorUnits: row.amountMinorUnits + amountMinorUnits }
        : row)
      : [...statement.payments, { transactionId: payment.id, amountMinorUnits, paidAt: payment.occurredAt }]
    const updated: CardStatementRecord = {
      ...statement,
      payments: updatedPayments,
      updated_at: new Date().toISOString()
    }
    validateCardStatementRecord(updated)
    await statements.put(updated)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('cardStatements', updated, statement))
    await tx.done
  }

  async unreconcilePayment(statementId: string, transactionId: string): Promise<void> {
    const database = await getDatabase()
    const tx = database.transaction(['cardStatements', 'syncOutbox'], 'readwrite')
    const store = tx.objectStore('cardStatements')
    const statement = await store.get(statementId)
    if (!statement || statement.deleted_at !== null) throw new TypeError('Ekstre kaydı bulunamadı.')
    if (!statement.payments.some(payment => payment.transactionId === transactionId)) {
      await tx.done
      return
    }
    const updated: CardStatementRecord = {
      ...statement,
      payments: statement.payments.filter(payment => payment.transactionId !== transactionId),
      updated_at: new Date().toISOString()
    }
    validateCardStatementRecord(updated)
    await store.put(updated)
    await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('cardStatements', updated, statement))
    await tx.done
  }

}
