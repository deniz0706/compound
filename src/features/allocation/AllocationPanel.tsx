import type { FormEventHandler } from 'react'
import type { FinancialAccount } from '../../domain/account'
import { calculateAccountBalance } from '../../domain/account'
import type { FinancialObligation } from '../../domain/obligation'
import type { FinancialTransaction } from '../../domain/transaction'
import type { CapitalGoal } from '../../domain/capital-goal'
import type { AllocationRule } from '../../domain/allocation'
import { calculateIncomeAllocation } from '../../domain/allocation'
import { createMoney, formatMoney, parseMoneyInput } from '../../domain/money'

interface AllocationPanelProps {
  accounts: FinancialAccount[]
  transactions: FinancialTransaction[]
  obligations: FinancialObligation[]
  capitalGoals: CapitalGoal[]
  monthPrefix: string
  monthIncome: number
  allocationRule: AllocationRule | null
  spendingPercent: string
  emergencyPercent: string
  investmentPercent: string
  allocationAmount: string
  allocationSourceAccount: string
  allocationEmergencyGoal: string
  allocationInvestmentGoal: string
  onSpendingPercentChange: (value: string) => void
  onEmergencyPercentChange: (value: string) => void
  onInvestmentPercentChange: (value: string) => void
  onAllocationAmountChange: (value: string) => void
  onSourceAccountChange: (value: string) => void
  onEmergencyGoalChange: (value: string) => void
  onInvestmentGoalChange: (value: string) => void
  onSaveRule: FormEventHandler<HTMLFormElement>
  onExecuteAllocation: FormEventHandler<HTMLFormElement>
}

const DEFAULT_RULE: Pick<AllocationRule, 'spendingBasisPoints' | 'emergencyBasisPoints' | 'investmentBasisPoints'> = {
  spendingBasisPoints: 5000,
  emergencyBasisPoints: 2000,
  investmentBasisPoints: 3000
}

export function AllocationPanel(props: AllocationPanelProps) {
  const {
    accounts, transactions, obligations, capitalGoals, monthPrefix, monthIncome, allocationRule,
    spendingPercent, emergencyPercent, investmentPercent, allocationAmount, allocationSourceAccount,
    allocationEmergencyGoal, allocationInvestmentGoal, onSpendingPercentChange, onEmergencyPercentChange,
    onInvestmentPercentChange, onAllocationAmountChange, onSourceAccountChange, onEmergencyGoalChange,
    onInvestmentGoalChange, onSaveRule, onExecuteAllocation
  } = props
  const rule = allocationRule ?? DEFAULT_RULE
  const dueThisMonth = obligations.filter(item => item.status === 'pending' && item.amount.currency === 'TRY' && item.dueOn.slice(0, 7) === monthPrefix)
  const preview = calculateIncomeAllocation({ minorUnits: monthIncome, currency: 'TRY' }, dueThisMonth.map(item => item.amount), rule)
  const totalPercent = Number(spendingPercent) + Number(emergencyPercent) + Number(investmentPercent)
  let executionPreview = null
  try {
    const parsed = parseMoneyInput(allocationAmount, 'TRY')
    if (parsed.minorUnits > 0) executionPreview = calculateIncomeAllocation(parsed, [], rule)
  } catch {
    // Keep the preview empty while the amount is incomplete.
  }
  const emergencyTargets = capitalGoals.filter(goal => goal.kind === 'emergency' && accounts.some(account => account.id === goal.accountId && account.type !== 'credit' && account.openingBalance.currency === 'TRY'))
  const investmentTargets = capitalGoals.filter(goal => goal.kind === 'investment' && accounts.some(account => account.id === goal.accountId && account.type !== 'credit' && account.openingBalance.currency === 'TRY'))
  const executedTransfers = transactions.filter(item => item.kind === 'transfer' && item.note?.includes('Para dağılımı ekranından kullanıcı onayıyla oluşturuldu.')).slice(0, 8)

  return <>
    <div className="section-heading section-heading-top"><div><h2>Geliri bilinçli dağıt</h2><p>Önce yaklaşan zorunlu ödemeleri ayır, kalan geliri hedeflerine böl.</p></div></div>
    <div className="budget-note">Bu ekran bir planlama hesabıdır; bankalar arasında otomatik para transferi yapmaz. Şimdilik TRY ve bu ay kaydedilmiş gelirler üzerinden çalışır.</div>
    <form className="entry-form allocation-form" onSubmit={onSaveRule}>
      <div className="form-heading"><div><h3>Dağılım kuralları</h3><p>Yüzdeler, zorunlu ödemeler ayrıldıktan sonra kalan tutara uygulanır.</p></div></div>
      <div className="allocation-fields">
        <label>Günlük harcama (%)<input type="number" min="0" max="100" step="0.01" value={spendingPercent} onChange={event => onSpendingPercentChange(event.target.value)} required /></label>
        <label>Acil durum rezervi (%)<input type="number" min="0" max="100" step="0.01" value={emergencyPercent} onChange={event => onEmergencyPercentChange(event.target.value)} required /></label>
        <label>Yatırım sermayesi (%)<input type="number" min="0" max="100" step="0.01" value={investmentPercent} onChange={event => onInvestmentPercentChange(event.target.value)} required /></label>
      </div>
      <div className={Math.abs(totalPercent - 100) < 0.000001 ? 'allocation-total valid' : 'allocation-total'}>Toplam: %{Number.isFinite(totalPercent) ? totalPercent.toFixed(2).replace('.', ',') : '—'} · Tam %100 olmalı</div>
      <button className="primary-button" type="submit">Dağılımı kaydet</button>
    </form>
    <div className="section-heading"><div><h2>Bu ayın dağılım simülasyonu</h2><p>{formatMoney(createMoney(monthIncome, 'TRY'))} kaydedilmiş gelir · {dueThisMonth.length} bekleyen zorunlu ödeme</p></div></div>
    <div className="allocation-results">
      <article className="allocation-result"><span>Önce ayrılan ödemeler</span><b>{formatMoney(preview.obligationsReserved)}</b><small>Bu ay vadesi gelen TRY yükümlülükleri</small></article>
      <article className="allocation-result"><span>Günlük harcama</span><b>{formatMoney(preview.spending)}</b><small>Kalan tutarın %{rule.spendingBasisPoints / 100}</small></article>
      <article className="allocation-result"><span>Acil durum rezervi</span><b>{formatMoney(preview.emergency)}</b><small>Beklenmedik giderler için ayrı havuz</small></article>
      <article className="allocation-result"><span>Yatırım sermayesi</span><b>{formatMoney(preview.investment)}</b><small>Uzun vadeli büyüme için</small></article>
    </div>
    {preview.obligationShortfall.minorUnits > 0 && <div className="error-banner">Zorunlu ödemeler gelirini {formatMoney(preview.obligationShortfall)} aşıyor. Bu ay dağıtılabilir tutar kalmadı.</div>}
    <form className="entry-form allocation-form" onSubmit={onExecuteAllocation}>
      <div className="form-heading"><div><h3>Gerçek para aktarımı</h3><p>Aktarılacak tutarı sen belirlersin; COMPOUND yalnızca onayladığında hesaplar arasında transfer kaydı oluşturur.</p></div></div>
      <label>Kaynak hesap<select value={allocationSourceAccount} onChange={event => onSourceAccountChange(event.target.value)} required><option value="">Kaynak hesabı seç</option>{accounts.filter(account => account.archivedAt == null && account.type !== 'credit' && account.openingBalance.currency === 'TRY').map(account => <option key={account.id} value={account.id}>{account.name} · {formatMoney(createMoney(calculateAccountBalance(account, transactions), 'TRY'))}</option>)}</select></label>
      <label>Dağıtılacak tutar (TRY)<input value={allocationAmount} onChange={event => onAllocationAmountChange(event.target.value)} inputMode="decimal" placeholder="Örn. 10.000" required /></label>
      <div className="allocation-fields">
        <label>Acil durum hedefi<select value={allocationEmergencyGoal} onChange={event => onEmergencyGoalChange(event.target.value)}><option value="">Hedef seç</option>{emergencyTargets.map(goal => <option key={goal.id} value={goal.id}>{goal.name}</option>)}</select></label>
        <label>Yatırım hedefi<select value={allocationInvestmentGoal} onChange={event => onInvestmentGoalChange(event.target.value)}><option value="">Hedef seç</option>{investmentTargets.map(goal => <option key={goal.id} value={goal.id}>{goal.name}</option>)}</select></label>
      </div>
      {executionPreview && <div className="allocation-results">
        <article className="allocation-result"><span>Günlük harcama · kaynakta kalır</span><b>{formatMoney(executionPreview.spending)}</b></article>
        <article className="allocation-result"><span>Acil durum aktarımı</span><b>{formatMoney(executionPreview.emergency)}</b></article>
        <article className="allocation-result"><span>Yatırım aktarımı</span><b>{formatMoney(executionPreview.investment)}</b></article>
      </div>}
      <div className="budget-note">Bu tutar, zorunlu ödemeler ve diğer ihtiyaçlar ayrıldıktan sonra gerçekten aktarabileceğin para olmalı. Günlük harcama payı kaynak hesapta kalır. İşlem geçmişine iki ayrı transfer olarak kaydedilir; iki transfer birlikte veya hiç kaydedilir.</div>
      <button className="primary-button" type="submit" disabled={!allocationSourceAccount || !allocationAmount}>Dağılımı hesaplara aktar</button>
    </form>
    {executedTransfers.length > 0 && <>
      <div className="section-heading"><div><h2>Gerçekleşen sermaye aktarımları</h2><p>Bu ekrandan onayladığın ve hesap hareketlerine kaydedilen transferler.</p></div></div>
      <div className="panel-card obligation-list">{executedTransfers.map(item => {
        const source = accounts.find(account => account.id === item.accountId)
        const destination = accounts.find(account => account.id === item.destinationAccountId)
        return <article className="obligation-row" key={item.id}>
          <div className="obligation-date"><b>{new Intl.DateTimeFormat('tr-TR', { day: '2-digit' }).format(new Date(item.occurredAt))}</b><small>{new Intl.DateTimeFormat('tr-TR', { month: 'short' }).format(new Date(item.occurredAt))}</small></div>
          <div className="obligation-info"><b>{item.title}</b><span>{source?.name ?? 'Kaynak hesap'} → {destination?.name ?? 'Hedef hesap'}</span></div>
          <strong>{formatMoney(item.amount)}</strong>
        </article>
      })}</div>
    </>}
    <div className="budget-note">Aylık simülasyon geçmiş gelirleri gösterir; gerçek aktarım formu ise senin girdiğin tutar üzerinden çalışır. Aynı aylık geliri otomatik olarak yeniden dağıtmaz.</div>
  </>
}
