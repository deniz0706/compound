import type { Money } from './money'
import type { RecordMetadata } from './record'

export interface InstallmentItem {
  dueOn: string
  amountMinorUnits: number
  status: 'pending' | 'paid'
  paidAt: string | null
}

export interface InstallmentPlan {
  count: number
  firstDueOn: string
  installments: InstallmentItem[]
}

export function createInstallmentPlan(totalMinorUnits: number, count: number, firstDueOn: string): InstallmentPlan {
  if (!Number.isSafeInteger(totalMinorUnits) || totalMinorUnits <= 0) throw new RangeError('Installment total must be a positive safe integer.')
  if (!Number.isInteger(count) || count < 2 || count > 36) throw new RangeError('Installment count must be between 2 and 36.')
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(firstDueOn)) throw new TypeError('First due date must be YYYY-MM-DD.')
  const [year, month, day] = firstDueOn.split('-').map(Number)
  const first = new Date(Date.UTC(year, month - 1, day))
  if (first.getUTCFullYear() !== year || first.getUTCMonth() !== month - 1 || first.getUTCDate() !== day) throw new TypeError('First due date must be a real calendar date.')
  const base = Math.floor(totalMinorUnits / count)
  const remainder = totalMinorUnits % count
  const installments = Array.from({ length: count }, (_, index) => {
    const monthIndex = month - 1 + index
    const dueYear = year + Math.floor(monthIndex / 12)
    const dueMonth = monthIndex % 12
    const lastDay = new Date(Date.UTC(dueYear, dueMonth + 1, 0)).getUTCDate()
    const dueDay = Math.min(day, lastDay)
    return {
      dueOn: dueYear + '-' + String(dueMonth + 1).padStart(2, '0') + '-' + String(dueDay).padStart(2, '0'),
      amountMinorUnits: base + (index < remainder ? 1 : 0),
      status: 'pending' as const,
      paidAt: null
    }
  })
  return { count, firstDueOn, installments }
}

export function validateInstallmentPlan(plan: InstallmentPlan, totalMinorUnits: number): void {
  if (!Number.isInteger(plan.count) || plan.count < 2 || plan.count > 36 || plan.installments.length !== plan.count) throw new TypeError('Installment schedule count is inconsistent.')
  const sum = plan.installments.reduce((total, item) => {
    if (!Number.isSafeInteger(item.amountMinorUnits) || item.amountMinorUnits <= 0) throw new RangeError('Installment amount must be positive.')
    if (item.status !== 'pending' && item.status !== 'paid') throw new TypeError('Invalid installment status.')
    if (item.status === 'paid' && !item.paidAt) throw new TypeError('Paid installments require a payment timestamp.')
    if (item.status === 'pending' && item.paidAt !== null) throw new TypeError('Pending installments cannot have a payment timestamp.')
    return total + item.amountMinorUnits
  }, 0)
  if (!Number.isSafeInteger(sum) || sum !== totalMinorUnits) throw new RangeError('Installment amounts must add up to the purchase total.')
}
