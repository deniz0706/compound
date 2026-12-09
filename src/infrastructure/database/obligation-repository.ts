import type { FinancialObligation } from '../../domain/obligation'
import { validateObligation } from '../../domain/obligation'
import { markDeleted } from '../../domain/record'
import { getDatabase } from './db'

export class IndexedDbObligationRepository {
  async save(obligation: FinancialObligation): Promise<void> {
    validateObligation(obligation)
    const database = await getDatabase()
    await database.put('obligations', obligation)
  }

  async findActive(): Promise<FinancialObligation[]> {
    const database = await getDatabase()
    return (await database.getAll('obligations'))
      .filter(item => item.deleted_at === null)
      .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.title.localeCompare(b.title, 'tr'))
  }

  async softDelete(id: string, now = new Date()): Promise<void> {
    const database = await getDatabase()
    const obligation = await database.get('obligations', id)
    if (!obligation || obligation.deleted_at !== null) return
    await database.put('obligations', markDeleted(obligation, now))
  }
}
