import type { Money } from './money'
import type { RecordMetadata } from './record'
import type { FinancialTransaction } from './transaction'

export type DebtDirection = 'payable' | 'receivable'
export type DebtStatus = 'active' | 'settled'

export interface DebtRepayment {
  transactionId: string
  amount: Money
  paidOn: string
  principalMinorUnits: number
  interestMinorUnits: number
  feeMinorUnits: number
}

export interface FinancialDebt extends RecordMetadata {
  direction: DebtDirection
  title: string
  counterparty: string
  principal: Money
  originTransactionId: string
  outstandingPrincipalMinorUnits: number
  openedOn: string
  dueOn: string | null
  annualInterestBasisPoints: number | null
  totalFeeMinorUnits: number
  status: DebtStatus
  repayments: DebtRepayment[]
  note: string | null
}

function validDate(value: string): boolean {
  if (typeof value !== 'string') return false
  const parts = value.split('-')
  if (parts.length !== 3 || parts.some(part => !/^\d+$/.test(part))) return false
  const [year, month, day] = parts.map(Number)
  if (parts[0].length !== 4 || parts[1].length !== 2 || parts[2].length !== 2) return false
  const date = new Date(0)
  date.setUTCHours(0, 0, 0, 0)
  date.setUTCFullYear(year, month - 1, day)
  return date.getUTCFullYear() === year && date.getUTCMonth() + 1 === month && date.getUTCDate() === day
}

function safeNonNegative(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(label + ' sıfır veya pozitif güvenli tam sayı olmalı.')
}

export function validateDebt(debt: FinancialDebt): void {
  if (!debt.title.trim() || !debt.counterparty.trim() || !debt.originTransactionId.trim()) throw new TypeError('Borç adı ve karşı taraf gerekli.')
  if (!['payable', 'receivable'].includes(debt.direction)) throw new TypeError('Borç yönü geçersiz.')
  if (!['active', 'settled'].includes(debt.status)) throw new TypeError('Borç durumu geçersiz.')
  if (!validDate(debt.openedOn) || (debt.dueOn !== null && (!validDate(debt.dueOn) || debt.dueOn < debt.openedOn))) throw new TypeError('Borç tarihleri geçersiz.')
  if (!Number.isSafeInteger(debt.principal.minorUnits) || debt.principal.minorUnits <= 0) throw new RangeError('Ana para pozitif güvenli tam sayı olmalı.')
  safeNonNegative(debt.outstandingPrincipalMinorUnits, 'Kalan ana para')
  safeNonNegative(debt.totalFeeMinorUnits, 'Toplam ücret')
  if (debt.outstandingPrincipalMinorUnits > debt.principal.minorUnits) throw new RangeError('Kalan ana para başlangıç anaparasını aşamaz.')
  if (debt.annualInterestBasisPoints !== null && (!Number.isSafeInteger(debt.annualInterestBasisPoints) || debt.annualInterestBasisPoints < 0 || debt.annualInterestBasisPoints > 100000)) throw new RangeError('Yıllık faiz oranı geçersiz.')
  let principalPaid = 0
  for (const repayment of debt.repayments) {
    if (!repayment.transactionId.trim() || !validDate(repayment.paidOn) || repayment.paidOn < debt.openedOn || repayment.amount.currency !== debt.principal.currency) throw new TypeError('Geri ödeme kaydı geçersiz.')
    if (!Number.isSafeInteger(repayment.amount.minorUnits) || repayment.amount.minorUnits <= 0) throw new RangeError('Geri ödeme tutarı pozitif olmalı.')
    safeNonNegative(repayment.principalMinorUnits, 'Anapara ödemesi')
    safeNonNegative(repayment.interestMinorUnits, 'Faiz ödemesi')
    safeNonNegative(repayment.feeMinorUnits, 'Masraf ödemesi')
    const components = repayment.principalMinorUnits + repayment.interestMinorUnits + repayment.feeMinorUnits
    if (!Number.isSafeInteger(components) || components !== repayment.amount.minorUnits) throw new RangeError('Geri ödeme dağılımı toplam tutarla eşleşmeli.')
    principalPaid += repayment.principalMinorUnits
    if (!Number.isSafeInteger(principalPaid)) throw new RangeError('Anapara ödeme toplamı güvenli sınırı aşıyor.')
  }
  if (debt.principal.minorUnits - principalPaid !== debt.outstandingPrincipalMinorUnits) throw new RangeError('Kalan anapara, geri ödeme geçmişiyle uyuşmuyor.')
  if ((debt.status === 'settled') !== (debt.outstandingPrincipalMinorUnits === 0)) throw new TypeError('Borç durumu kalan anaparayla uyuşmuyor.')
  const ids = new Set<string>()
  for (const repayment of debt.repayments) {
    if (ids.has(repayment.transactionId)) throw new TypeError('Aynı defter işlemi birden fazla kez eşleştirilemez.')
    ids.add(repayment.transactionId)
  }
}

/**
 * Estimates simple interest on the outstanding principal from opening/last repayment
 * through the requested date. It does not compound interest or replace a lender's
 * contractual amortization schedule.
 */
export function calculateDebtInterestAccrued(debt: FinancialDebt, asOfDate: string): Money {
  validateDebt(debt)
  if (!validDate(asOfDate)) throw new TypeError('Faiz hesaplama tarihi geçersiz.')
  if (debt.status !== 'active' || debt.annualInterestBasisPoints === null || debt.annualInterestBasisPoints === 0) {
    return { minorUnits: 0, currency: debt.principal.currency }
  }
  const lastRepaymentDate = debt.repayments.reduce(
    (latest, repayment) => repayment.paidOn > latest ? repayment.paidOn : latest,
    debt.openedOn
  )
  const days = Math.max(0, Math.floor((Date.parse(asOfDate + 'T00:00:00Z') - Date.parse(lastRepaymentDate + 'T00:00:00Z')) / 86_400_000))
  const denominator = 365n * 10_000n
  const numerator = BigInt(debt.outstandingPrincipalMinorUnits) * BigInt(debt.annualInterestBasisPoints) * BigInt(days)
  const rounded = (numerator + denominator / 2n) / denominator
  if (rounded > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Faiz tahmini güvenli sayı sınırını aşıyor.')
  return { minorUnits: Number(rounded), currency: debt.principal.currency }
}

/** Net-worth sign: payables reduce wealth; receivables increase it. */
export function calculateDebtNetWorthEffect(debts: FinancialDebt[], currency: Money['currency']): number {
  let total = 0
  for (const debt of debts) {
    validateDebt(debt)
    if (debt.deleted_at !== null || debt.status !== 'active' || debt.principal.currency !== currency) continue
    total += debt.direction === 'payable' ? -debt.outstandingPrincipalMinorUnits : debt.outstandingPrincipalMinorUnits
    if (!Number.isSafeInteger(total)) throw new RangeError('Borç net varlık toplamı güvenli sınırı aşıyor.')
  }
  return total
}

/** Ensures a repayment is linked to the correct cash-flow direction and currency. */
export function validateDebtRepaymentTransaction(
  debt: FinancialDebt,
  repayment: DebtRepayment,
  transaction: FinancialTransaction
): void {
  const expectedKind = debt.direction === 'payable' ? 'expense' : 'income'
  if (transaction.id !== repayment.transactionId || transaction.occurredAt.slice(0, 10) !== repayment.paidOn || transaction.deleted_at !== null || transaction.kind !== expectedKind ||
      transaction.amount.currency !== debt.principal.currency ||
      transaction.amount.minorUnits !== repayment.amount.minorUnits ||
      transaction.debtAllocation?.debtId !== debt.id ||
      transaction.debtAllocation?.stage !== 'repayment' ||
      transaction.debtAllocation?.direction !== debt.direction ||
      transaction.debtAllocation?.principalMinorUnits !== repayment.principalMinorUnits ||
      transaction.debtAllocation?.interestMinorUnits !== repayment.interestMinorUnits ||
      transaction.debtAllocation?.feeMinorUnits !== repayment.feeMinorUnits) {
    throw new TypeError('Borç geri ödemesi doğru yönde, etkin ve yeterli tutarda bir defter işlemine bağlanmalı.')
  }
}


export function validateDebtOriginationTransaction(debt: FinancialDebt, transaction: FinancialTransaction): void {
  const expectedKind = debt.direction === 'payable' ? 'income' : 'expense'
  if (transaction.id !== debt.originTransactionId || transaction.occurredAt.slice(0, 10) !== debt.openedOn || transaction.deleted_at !== null || transaction.kind !== expectedKind ||
      transaction.amount.currency !== debt.principal.currency ||
      transaction.amount.minorUnits !== debt.principal.minorUnits ||
      transaction.debtAllocation?.debtId !== debt.id ||
      transaction.debtAllocation?.stage !== 'origination' ||
      transaction.debtAllocation?.direction !== debt.direction ||
      transaction.debtAllocation?.principalMinorUnits !== debt.principal.minorUnits ||
      transaction.debtAllocation?.interestMinorUnits !== 0 ||
      transaction.debtAllocation?.feeMinorUnits !== 0) {
    throw new TypeError('Borç başlangıç hareketi anapara, yön ve para birimiyle tam eşleşmeli.')
  }
}


export interface DebtAmortizationRow {
  installmentNumber: number
  dueOn: string
  payment: Money
  principal: Money
  interest: Money
  remainingPrincipal: Money
}

function addMonthsClamped(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number)
  const targetMonth = month - 1 + months
  const targetYear = year + Math.floor(targetMonth / 12)
  const normalizedMonth = ((targetMonth % 12) + 12) % 12
  const lastDay = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate()
  return [targetYear, String(normalizedMonth + 1).padStart(2, '0'), String(Math.min(day, lastDay)).padStart(2, '0')].join('-')
}

/**
 * Builds an illustrative fixed-payment monthly schedule from the current outstanding
 * principal. It uses a nominal annual rate divided by 12 and rounded minor units;
 * lender-specific compounding, taxes, insurance and fees are not inferred.
 */
export function buildDebtAmortizationSchedule(
  debt: FinancialDebt,
  installmentCount: number,
  firstPaymentOn: string
): DebtAmortizationRow[] {
  validateDebt(debt)
  if (debt.status !== 'active' || debt.outstandingPrincipalMinorUnits <= 0) throw new TypeError('Yalnızca aktif borçlar için ödeme planı oluşturulabilir.')
  if (!Number.isSafeInteger(installmentCount) || installmentCount < 1 || installmentCount > 600) throw new RangeError('Taksit sayısı 1–600 arasında tam sayı olmalı.')
  if (!validDate(firstPaymentOn)) throw new TypeError('İlk taksit tarihi geçersiz.')
  const currency = debt.principal.currency
  const monthlyRate = (debt.annualInterestBasisPoints ?? 0) / 1_200_000
  const principal = debt.outstandingPrincipalMinorUnits
  const rawPayment = monthlyRate === 0
    ? principal / installmentCount
    : principal * monthlyRate / (1 - Math.pow(1 + monthlyRate, -installmentCount))
  if (!Number.isFinite(rawPayment) || rawPayment > Number.MAX_SAFE_INTEGER) throw new RangeError('Taksit tutarı güvenli sayı sınırını aşıyor.')
  const regularPayment = Math.max(1, Math.round(rawPayment))
  const rows: DebtAmortizationRow[] = []
  let remaining = principal
  for (let index = 0; index < installmentCount && remaining > 0; index += 1) {
    const interest = Math.round(remaining * monthlyRate)
    const payment = index === installmentCount - 1
      ? remaining + interest
      : Math.min(remaining + interest, regularPayment)
    const principalPart = payment - interest
    if (principalPart <= 0) throw new RangeError('Taksit tutarı aylık faiz tutarını karşılamıyor.')
    remaining = Math.max(0, remaining - principalPart)
    rows.push({
      installmentNumber: index + 1,
      dueOn: addMonthsClamped(firstPaymentOn, index),
      payment: { minorUnits: payment, currency },
      principal: { minorUnits: principalPart, currency },
      interest: { minorUnits: interest, currency },
      remainingPrincipal: { minorUnits: remaining, currency }
    })
  }
  if (remaining > 0) throw new RangeError('Seçilen taksit sayısı borcu kapatmaya yetmiyor.')
  return rows
}
