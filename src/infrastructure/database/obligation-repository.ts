import type { FinancialObligation } from '../../domain/obligation'
import { normalizePaymentCommitment, validateObligation } from '../../domain/obligation'
import { markDeleted } from '../../domain/record'
import { getDatabase } from './db'
import { createSyncOutboxEntry, persistLocalMutation } from '../sync/indexeddb-sync-outbox'

export class IndexedDbObligationRepository {
  async save(obligation: FinancialObligation): Promise<void> {
    const normalized = normalizePaymentCommitment(obligation)
    validateObligation(normalized)
    const database = await getDatabase()
    if (normalized.accountId && normalized.deleted_at === null) {
      const tx = database.transaction(['accounts', 'obligations', 'syncOutbox'], 'readwrite')
      const done = tx.done
      try {
        const account = await tx.objectStore('accounts').get(normalized.accountId)
        if (!account || account.deleted_at !== null || account.archivedAt != null) throw new TypeError('Ödeme hesabı bulunamadı veya etkin değil.')
        if (account.openingBalance.currency !== normalized.amount.currency) throw new TypeError('Ödeme ve hesap para birimleri eşleşmiyor.')
        const store = tx.objectStore('obligations')
        const previous = await store.get(obligation.id)
        const entry = createSyncOutboxEntry('obligations', normalized, previous)
        await store.put(normalized)
        await tx.objectStore('syncOutbox').add(entry)
        await done
        return
      } catch (cause) {
        await done.catch(() => undefined)
        throw cause
      }
    }
    await persistLocalMutation('obligations', normalized)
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
