import type { FinancialObligation } from '../../domain/obligation'
import { validateObligation } from '../../domain/obligation'
import { markDeleted } from '../../domain/record'
import { getDatabase } from './db'
import { createSyncOutboxEntry, persistLocalMutation } from '../sync/indexeddb-sync-outbox'

export class IndexedDbObligationRepository {
  async save(obligation: FinancialObligation): Promise<void> {
    validateObligation(obligation)
    const database = await getDatabase()
    if (obligation.accountId && obligation.deleted_at === null) {
      const tx = database.transaction(['accounts', 'obligations', 'syncOutbox'], 'readwrite')
      const account = await tx.objectStore('accounts').get(obligation.accountId)
      if (!account || account.deleted_at !== null || account.archivedAt != null) throw new TypeError('Ödeme hesabı bulunamadı veya etkin değil.')
      if (account.openingBalance.currency !== obligation.amount.currency) throw new TypeError('Ödeme ve hesap para birimleri eşleşmiyor.')
      const store = tx.objectStore('obligations')
      const previous = await store.get(obligation.id)
      const entry = createSyncOutboxEntry('obligations', obligation, previous)
      await store.put(obligation)
      await tx.objectStore('syncOutbox').add(entry)
      await tx.done
      return
    }
    await persistLocalMutation('obligations', obligation)
  }

  async findActive(): Promise<FinancialObligation[]> {
    const database = await getDatabase()
    return (await database.getAll('obligations'))
      .filter(item => item.deleted_at === null)
      .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.title.localeCompare(b.title, 'tr'))
  }

  async softDelete(id: string, now = new Date()): Promise<void> {
    const database = await getDatabase()
    const tx = database.transaction(['obligations', 'syncOutbox'], 'readwrite')
    const store = tx.objectStore('obligations')
    const obligation = await store.get(id)
    if (!obligation || obligation.deleted_at !== null) {
      await tx.done
      return
    }
    const deleted = markDeleted(obligation, now)
    const entry = createSyncOutboxEntry('obligations', deleted, obligation, now)
    await store.put(deleted)
    await tx.objectStore('syncOutbox').add(entry)
    await tx.done
  }
}
