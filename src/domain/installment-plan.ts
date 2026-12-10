export interface InstallmentPaymentAllocation {
  transactionId: string
  amountMinorUnits: number
  paidAt: string
}

export interface InstallmentItem {
  dueOn: string
  amountMinorUnits: number
  status: 'pending' | 'paid'
  paidAt: string | null
  /** Existing ledger transfers that evidence payment of this installment. */
  payments?: InstallmentPaymentAllocation[]
}

export interface InstallmentPlan {
  count: number
  firstDueOn: string
  installments: InstallmentItem[]
}

export function getInstallmentPaidMinorUnits(item: InstallmentItem): number {
  return (item.payments ?? []).reduce((sum, payment) => sum + payment.amountMinorUnits, 0)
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
      paidAt: null,
      payments: []
    }
  })
  return { count, firstDueOn, installments }
}

export function validateInstallmentPlan(plan: InstallmentPlan, totalMinorUnits: number): void {
  if (!Number.isInteger(plan.count) || plan.count < 2 || plan.count > 36 || plan.installments.length !== plan.count) throw new TypeError('Installment schedule count is inconsistent.')
  const sum = plan.installments.reduce((total, item) => {
    if (!Number.isSafeInteger(item.amountMinorUnits) || item.amountMinorUnits <= 0) throw new RangeError('Installment amount must be positive.')
    if (item.status !== 'pending' && item.status !== 'paid') throw new TypeError('Invalid installment status.')
    if (!Array.isArray(item.payments ?? [])) throw new TypeError('Installment payment references must be a list.')
    const paymentIds = new Set<string>()
    const paidFromTransfers = (item.payments ?? []).reduce((paid, payment) => {
      if (!payment.transactionId?.trim() || paymentIds.has(payment.transactionId)) throw new TypeError('An installment cannot reference the same payment transfer twice.')
      paymentIds.add(payment.transactionId)
      if (!Number.isSafeInteger(payment.amountMinorUnits) || payment.amountMinorUnits <= 0 || !Number.isFinite(Date.parse(payment.paidAt))) throw new TypeError('Installment payment allocation is invalid.')
      const next = paid + payment.amountMinorUnits
      if (!Number.isSafeInteger(next)) throw new RangeError('Installment payment total exceeds the safe integer range.')
      return next
    }, 0)
    if (paidFromTransfers > item.amountMinorUnits) throw new RangeError('Installment payments cannot exceed the installment amount.')
    if (item.status === 'paid' && !item.paidAt) throw new TypeError('Paid installments require a payment timestamp.')
    if (item.status === 'pending' && item.paidAt !== null) throw new TypeError('Pending installments cannot have a payment timestamp.')
    if (paidFromTransfers > 0 && paidFromTransfers < item.amountMinorUnits && item.status === 'paid') throw new TypeError('A partially matched installment cannot be marked fully paid.')
    if (paidFromTransfers === item.amountMinorUnits && item.status !== 'paid') throw new TypeError('A fully matched installment must be marked paid.')
    return total + item.amountMinorUnits
  }, 0)
  if (!Number.isSafeInteger(sum) || sum !== totalMinorUnits) throw new RangeError('Installment amounts must add up to the purchase total.')
}
