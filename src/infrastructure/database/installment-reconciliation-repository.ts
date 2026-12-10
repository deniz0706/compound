import { localDateString } from '../../domain/date'
import { validateTransaction, type FinancialTransaction } from '../../domain/transaction'
import { getInstallmentPaidMinorUnits } from '../../domain/installment-plan'
import { createSyncOutboxEntry } from '../sync/indexeddb-sync-outbox'
import { getDatabase } from './db'

export interface InstallmentReconciliationResult {
  allocatedMinorUnits: number
  installmentCount: number
}

/**
 * Matches a real bank-to-card transfer to the oldest due installment parts.
 * This is payment evidence only: it never creates a ledger movement or changes
 * the card balance. Statement reconciliation remains a separate, overlapping
 * view of the same transfer and is therefore not added to these allocations.
 */
export class IndexedDbInstallmentReconciliationRepository {
  async reconcilePayment(transactionId: string): Promise<InstallmentReconciliationResult> {
    const database = await getDatabase()
    const tx = database.transaction(['accounts', 'transactions', 'syncOutbox'], 'readwrite')
    const accounts = tx.objectStore('accounts')
    const store = tx.objectStore('transactions')
    const payment = await store.get(transactionId)
    if (!payment || payment.deleted_at !== null || payment.kind !== 'transfer' || !payment.destinationAccountId) {
      throw new TypeError('Mutabakat için etkin bir karta geri ödeme transferi gerekli.')
    }
    const [source, card, allTransactions] = await Promise.all([
      accounts.get(payment.accountId),
      accounts.get(payment.destinationAccountId),
      store.getAll()
    ])
    if (!source || source.deleted_at !== null || source.archivedAt != null || source.type === 'credit' ||
        !card || card.deleted_at !== null || card.archivedAt != null || card.type !== 'credit' ||
        source.openingBalance.currency !== payment.amount.currency ||
        card.openingBalance.currency !== payment.amount.currency) {
      throw new TypeError('Geri ödeme, aynı para biriminde etkin bir banka/nakit hesabından etkin kredi kartına yapılmış olmalı.')
    }

    const alreadyMatched = allTransactions.flatMap(item => item.installmentPlan?.installments ?? [])
      .flatMap(item => item.payments ?? [])
      .filter(item => item.transactionId === payment.id)
      .reduce((sum, item) => sum + item.amountMinorUnits, 0)
    if (!Number.isSafeInteger(alreadyMatched) || alreadyMatched > payment.amount.minorUnits) {
      throw new TypeError('Mevcut taksit eşleştirmeleri geri ödeme tutarını aşıyor; önce veriyi denetle.')
    }
    let remaining = payment.amount.minorUnits - alreadyMatched
    if (remaining === 0) {
      await tx.done
      return { allocatedMinorUnits: 0, installmentCount: 0 }
    }

    const paymentDate = localDateString(new Date(payment.occurredAt))
    const candidates = allTransactions
      .filter(item => item.deleted_at === null && item.kind === 'expense' && item.accountId === card.id && item.installmentPlan)
      .flatMap(purchase => purchase.installmentPlan!.installments.map((part, index) => ({ purchase, part, index })))
      .filter(({ part }) => part.dueOn <= paymentDate && !(part.status === 'paid' && !(part.payments?.length)))
      .sort((a, b) => a.part.dueOn.localeCompare(b.part.dueOn) || a.purchase.occurredAt.localeCompare(b.purchase.occurredAt) || a.index - b.index)

    let allocatedMinorUnits = 0
    let installmentCount = 0
    const changed = new Map<string, FinancialTransaction>()
    for (const candidate of candidates) {
      if (remaining <= 0) break
      const current = changed.get(candidate.purchase.id) ?? candidate.purchase
      const plan = current.installmentPlan!
      const part = plan.installments[candidate.index]
      const paid = getInstallmentPaidMinorUnits(part)
      const due = part.amountMinorUnits - paid
      if (due <= 0) continue
      const amount = Math.min(remaining, due)
      const existingAllocation = (part.payments ?? []).find(item => item.transactionId === payment.id)
      const nextPayments = existingAllocation
        ? (part.payments ?? []).map(item => item.transactionId === payment.id
          ? { ...item, amountMinorUnits: item.amountMinorUnits + amount }
          : item)
        : [...(part.payments ?? []), {
          transactionId: payment.id,
          amountMinorUnits: amount,
          paidAt: payment.occurredAt
        }]
      const nextPaid = paid + amount
      const updatedPart = {
        ...part,
        payments: nextPayments,
        status: nextPaid === part.amountMinorUnits ? 'paid' as const : 'pending' as const,
        paidAt: nextPaid === part.amountMinorUnits ? payment.occurredAt : null
      }
      const installments = plan.installments.map((item, index) => index === candidate.index ? updatedPart : item)
      const updated: FinancialTransaction = {
        ...current,
        installmentPlan: { ...plan, installments },
        updated_at: new Date().toISOString()
      }
      validateTransaction(updated)
      changed.set(updated.id, updated)
      remaining -= amount
      allocatedMinorUnits += amount
      installmentCount += 1
    }

    for (const updated of changed.values()) {
      const previous = await store.get(updated.id)
      await store.put(updated)
      await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('transactions', updated, previous))
    }
    await tx.done
    return { allocatedMinorUnits, installmentCount }
  }

  async unreconcilePayment(transactionId: string): Promise<number> {
    const database = await getDatabase()
    const tx = database.transaction(['transactions', 'syncOutbox'], 'readwrite')
    const store = tx.objectStore('transactions')
    const all = await store.getAll()
    let changedCount = 0
    for (const purchase of all) {
      if (purchase.deleted_at !== null || !purchase.installmentPlan) continue
      let changed = false
      const installments = purchase.installmentPlan.installments.map(part => {
        const payments = (part.payments ?? []).filter(payment => payment.transactionId !== transactionId)
        if (payments.length === (part.payments ?? []).length) return part
        changed = true
        const paid = payments.reduce((sum, payment) => sum + payment.amountMinorUnits, 0)
        const fullyMatched = paid === part.amountMinorUnits
        const latestPayment = payments.reduce<string | null>((latest, payment) => !latest || payment.paidAt > latest ? payment.paidAt : latest, null)
        return {
          ...part,
          payments,
          status: fullyMatched ? 'paid' as const : 'pending' as const,
          paidAt: fullyMatched ? latestPayment : null
        }
      })
      if (!changed) continue
      const updated: FinancialTransaction = {
        ...purchase,
        installmentPlan: { ...purchase.installmentPlan, installments },
        updated_at: new Date().toISOString()
      }
      validateTransaction(updated)
      await store.put(updated)
      await tx.objectStore('syncOutbox').add(createSyncOutboxEntry('transactions', updated, purchase))
      changedCount += 1
    }
    await tx.done
    return changedCount
  }
}
