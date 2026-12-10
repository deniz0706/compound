import type { Money } from './money'
import { localDateString } from './date'
import type { RecordMetadata } from './record'
import type { TransactionKind } from './transaction'
export type RecurringFrequency = 'once' | 'weekly' | 'monthly' | 'yearly'
export type RecurringStatus = 'active' | 'paused' | 'completed'
export interface RecurringTransaction extends RecordMetadata {
  title: string; kind: TransactionKind; amount: Money; accountId: string; destinationAccountId?: string | null; categoryId: string | null; autoPost?: boolean
  frequency: RecurringFrequency; interval: number; nextDueOn: string; anchorDay: number; anchorMonth: number
  endDate: string | null; status: RecurringStatus; note: string | null
}
function parseDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new TypeError('Date must be YYYY-MM-DD.')
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) throw new TypeError('Date must be a real calendar date.')
  return date
}
export function validateRecurringTransaction(item: RecurringTransaction): void {
  if (!item.title.trim() || !item.accountId) throw new TypeError('Recurring title and account are required.')
  if (item.kind === 'transfer' && (!item.destinationAccountId || item.destinationAccountId === item.accountId)) throw new TypeError('Recurring transfers require two different accounts.')
  if (item.kind !== 'transfer' && item.destinationAccountId) throw new TypeError('Only recurring transfers can have a destination account.')
  if (!Number.isSafeInteger(item.amount.minorUnits) || item.amount.minorUnits <= 0) throw new RangeError('Recurring amount must be positive.')
  if (!['once','weekly','monthly','yearly'].includes(item.frequency)) throw new TypeError('Invalid recurring frequency.')
  if (!Number.isInteger(item.interval) || item.interval < 1 || item.interval > 12) throw new RangeError('Recurring interval must be between 1 and 12.')
  parseDate(item.nextDueOn)
  if (!Number.isInteger(item.anchorDay) || item.anchorDay < 1 || item.anchorDay > 31) throw new RangeError('Invalid recurring anchor day.')
  if (!Number.isInteger(item.anchorMonth) || item.anchorMonth < 1 || item.anchorMonth > 12) throw new RangeError('Invalid recurring anchor month.')
  if (item.endDate && parseDate(item.endDate).getTime() < parseDate(item.nextDueOn).getTime()) throw new RangeError('End date cannot be before the next due date.')
  if (!['active','paused','completed'].includes(item.status)) throw new TypeError('Invalid recurring status.')
}
export function advanceRecurringTemplate(item: RecurringTransaction, now = new Date()): RecurringTransaction {
  const current = parseDate(item.nextDueOn); let next: Date
  if (item.frequency === 'once') return { ...item, status: 'completed', updated_at: now.toISOString() }
  if (item.frequency === 'weekly') { next = new Date(current); next.setUTCDate(next.getUTCDate() + item.interval * 7) }
  else if (item.frequency === 'monthly') { const index = current.getUTCFullYear() * 12 + current.getUTCMonth() + item.interval; const year = Math.floor(index / 12), month = index % 12; next = new Date(Date.UTC(year, month, Math.min(item.anchorDay, new Date(Date.UTC(year, month + 1, 0)).getUTCDate()))) }
  else { const year = current.getUTCFullYear() + item.interval, month = item.anchorMonth - 1; next = new Date(Date.UTC(year, month, Math.min(item.anchorDay, new Date(Date.UTC(year, month + 1, 0)).getUTCDate()))) }
  const nextDueOn = localDateString(next, 'UTC')
  return { ...item, nextDueOn, status: item.endDate && nextDueOn > item.endDate ? 'completed' : item.status, updated_at: now.toISOString() }
}

export interface RecurringForecastOccurrence {
  templateId: string
  title: string
  kind: TransactionKind
  amount: Money
  accountId: string
  destinationAccountId: string | null
  dueOn: string
  /** Distinguishes one-off expectations from recurring schedules in downstream planning views. */
  frequency?: RecurringFrequency
}

export function forecastRecurringOccurrences(templates: RecurringTransaction[], fromDate: string, throughDate: string): RecurringForecastOccurrence[] {
  const from = parseDate(fromDate)
  const through = parseDate(throughDate)
  if (through.getTime() < from.getTime()) throw new RangeError('Forecast end date cannot precede start date.')
  const results: RecurringForecastOccurrence[] = []
  for (const template of templates) {
    validateRecurringTransaction(template)
    if (template.deleted_at !== null || template.status !== 'active') continue
    let current = template
    let iterations = 0
    while (current.nextDueOn <= throughDate && iterations < 520) {
      if (current.nextDueOn >= fromDate) results.push({ templateId: template.id, title: template.title, kind: template.kind, amount: template.amount, accountId: template.accountId, destinationAccountId: template.destinationAccountId ?? null, dueOn: current.nextDueOn, frequency: template.frequency })
      const next = advanceRecurringTemplate(current)
      if (next.status !== 'completed' && next.nextDueOn <= current.nextDueOn) throw new Error('Recurring schedule did not advance.')
      current = next
      if (current.status === 'completed') break
      iterations += 1
    }
  }
  return results.sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.title.localeCompare(b.title, 'tr-TR'))
}

/** Returns due occurrences without mutating templates; auto-post catch-up is capped per template. */
export function getDueRecurringOccurrences(
  templates: RecurringTransaction[],
  today: string,
  maximumCatchUpPerTemplate = 3
): RecurringForecastOccurrence[] {
  parseDate(today)
  if (!Number.isInteger(maximumCatchUpPerTemplate) || maximumCatchUpPerTemplate < 1 || maximumCatchUpPerTemplate > 12) {
    throw new RangeError('Catch-up limit must be between 1 and 12.')
  }
  const due: RecurringForecastOccurrence[] = []
  for (const template of templates) {
    if (!template.autoPost || template.status !== 'active' || template.deleted_at !== null) continue
    let current = template
    let count = 0
    while (current.nextDueOn <= today && count < maximumCatchUpPerTemplate) {
      due.push({
        templateId: template.id, title: template.title, kind: template.kind,
        amount: template.amount, accountId: template.accountId,
        destinationAccountId: template.destinationAccountId ?? null, dueOn: current.nextDueOn
      })
      const next = advanceRecurringTemplate(current)
      if (next.status !== 'completed' && next.nextDueOn <= current.nextDueOn) throw new Error('Recurring schedule did not advance.')
      current = next
      count += 1
      if (current.status === 'completed') break
    }
  }
  return due.sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.title.localeCompare(b.title, 'tr-TR'))
}
