import { calculateIncomeAllocation, type AllocationRule } from '../../domain/allocation'
import type { CapitalGoal } from '../../domain/capital-goal'
import type { FinancialObligation } from '../../domain/obligation'
import type { FinancialTransaction } from '../../domain/transaction'
import { formatMoney } from '../../domain/money'
import { localDateString, localMonthKey } from '../../domain/date'

interface IncomeAllocationPromptProps {
  transaction: FinancialTransaction
  obligations: FinancialObligation[]
  allocationRule: AllocationRule | null
  capitalGoals: CapitalGoal[]
  emergencyGoalId: string
  investmentGoalId: string
  onEmergencyGoalChange: (id: string) => void
  onInvestmentGoalChange: (id: string) => void
  onDismiss: () => void
  onApply: () => void
}

export function IncomeAllocationPrompt({
  transaction, obligations, allocationRule, capitalGoals, emergencyGoalId, investmentGoalId,
  onEmergencyGoalChange, onInvestmentGoalChange, onDismiss, onApply
}: IncomeAllocationPromptProps) {
  const due = obligations.filter(item =>
    item.status === 'pending' &&
    item.deleted_at === null &&
    item.amount.currency === transaction.amount.currency &&
    item.dueOn >= localDateString() &&
    item.dueOn.slice(0, 7) === localMonthKey()
  )
  const split = calculateIncomeAllocation(
    transaction.amount,
    due.map(item => item.amount),
    allocationRule ?? { spendingBasisPoints: 5000, emergencyBasisPoints: 2000, investmentBasisPoints: 3000 }
  )

  return <div className="modal-backdrop" role="presentation">
    <section className="income-allocation-sheet" role="dialog" aria-modal="true" aria-labelledby="income-allocation-title">
      <div className="form-heading">
        <div><h3 id="income-allocation-title">Gelir dağılımı önerisi</h3><p>{transaction.title} · {formatMoney(transaction.amount)}</p></div>
        <button type="button" className="icon-button" onClick={onDismiss} aria-label="Öneriyi kapat">×</button>
      </div>
      <div className="allocation-results">
        <article className="allocation-result"><span>Ödemelere ayrılan</span><b>{formatMoney(split.obligationsReserved)}</b></article>
        <article className="allocation-result"><span>Harcama için kalan</span><b>{formatMoney(split.spending)}</b></article>
        <article className="allocation-result"><span>Acil durum</span><b>{formatMoney(split.emergency)}</b></article>
        <article className="allocation-result"><span>Yatırım</span><b>{formatMoney(split.investment)}</b></article>
      </div>
      {split.emergency.minorUnits > 0 && <label>Acil durum hedefi
        <select value={emergencyGoalId} onChange={event => onEmergencyGoalChange(event.target.value)}>
          <option value="">Hedef seç</option>
          {capitalGoals.filter(goal => goal.kind === 'emergency').map(goal => <option key={goal.id} value={goal.id}>{goal.name}</option>)}
        </select>
      </label>}
      {split.investment.minorUnits > 0 && <label>Yatırım hedefi
        <select value={investmentGoalId} onChange={event => onInvestmentGoalChange(event.target.value)}>
          <option value="">Hedef seç</option>
          {capitalGoals.filter(goal => goal.kind === 'investment').map(goal => <option key={goal.id} value={goal.id}>{goal.name}</option>)}
        </select>
      </label>}
      <p className="field-hint">Bu yalnızca öneridir. Onaylarsan seçtiğin hedeflere transfer kayıtları tek bir atomik işlemle eklenir. Bankaya para gönderilmez.</p>
      <div className="form-actions">
        <button type="button" className="secondary-button" onClick={onDismiss}>Şimdi değil</button>
        <button type="button" className="primary-button" onClick={onApply}>Öneriyi uygula</button>
      </div>
    </section>
  </div>
}
