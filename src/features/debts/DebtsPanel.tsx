import { useMemo, useState, type FormEvent } from 'react'
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Plus, X } from 'lucide-react'
import type { FinancialAccount } from '../../domain/account'
import { buildDebtAmortizationSchedule, calculateDebtInterestAccrued, type FinancialDebt, type DebtRepayment } from '../../domain/debt'
import type { FinancialTransaction } from '../../domain/transaction'
import type { FinancialCategory } from '../../domain/category'
import { createMoney, formatMoney, parseMoneyInput } from '../../domain/money'
import { newRecordMetadata } from '../../domain/record'
import { localDateNoonIso, localDateString } from '../../domain/date'

interface DebtsPanelProps {
  debts: FinancialDebt[]
  accounts: FinancialAccount[]
  categories: FinancialCategory[]
  onCreate: (debt: FinancialDebt, origin: FinancialTransaction) => Promise<void>
  onRepay: (debt: FinancialDebt, repayment: DebtRepayment, transaction: FinancialTransaction) => Promise<void>
}

export function DebtsPanel({ debts, accounts, categories, onCreate, onRepay }: DebtsPanelProps) {
  const cashAccounts = useMemo(() => accounts.filter(item =>
    item.deleted_at === null && item.archivedAt == null && item.type !== 'credit'
  ), [accounts])
  const [showCreate, setShowCreate] = useState(false)
  const [direction, setDirection] = useState<FinancialDebt['direction']>('payable')
  const [title, setTitle] = useState('')
  const [counterparty, setCounterparty] = useState('')
  const [principal, setPrincipal] = useState('')
  const [originAccountId, setOriginAccountId] = useState('')
  const [openedOn, setOpenedOn] = useState(localDateString())
  const [dueOn, setDueOn] = useState('')
  const [interestRate, setInterestRate] = useState('')
  const [note, setNote] = useState('')
  const [repayingDebtId, setRepayingDebtId] = useState('')
  const [repaymentPrincipal, setRepaymentPrincipal] = useState('')
  const [repaymentInterest, setRepaymentInterest] = useState('')
  const [repaymentFee, setRepaymentFee] = useState('')
  const [repaymentAccountId, setRepaymentAccountId] = useState('')
  const [repaymentCategoryId, setRepaymentCategoryId] = useState('')
  const [repaymentDate, setRepaymentDate] = useState(localDateString())
  const [scheduleMonths, setScheduleMonths] = useState('12')
  const [scheduleFirstPaymentOn, setScheduleFirstPaymentOn] = useState(localDateString())
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const activeDebts = debts.filter(item => item.deleted_at === null && item.status === 'active')
  const totalPayableTRY = activeDebts.filter(item => item.direction === 'payable' && item.principal.currency === 'TRY').reduce((sum, item) => sum + item.outstandingPrincipalMinorUnits, 0)
  const totalReceivableTRY = activeDebts.filter(item => item.direction === 'receivable' && item.principal.currency === 'TRY').reduce((sum, item) => sum + item.outstandingPrincipalMinorUnits, 0)

  const createDebt = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setMessage('')
    const account = cashAccounts.find(item => item.id === originAccountId)
    if (!account) { setMessage('Borç hareketinin kaydedileceği hesabı seç.'); return }
    setBusy(true)
    try {
      const amount = parseMoneyInput(principal, account.openingBalance.currency)
      if (amount.minorUnits <= 0) throw new RangeError('Ana para sıfırdan büyük olmalı.')
      const rate = interestRate.trim() ? Number(interestRate.replace(',', '.')) : null
      if (rate !== null && (!Number.isFinite(rate) || rate < 0 || rate > 1000)) throw new RangeError('Yıllık faiz oranı %0–%1000 aralığında olmalı.')
      const now = new Date()
      const debtMetadata = newRecordMetadata(now)
      const originMetadata = newRecordMetadata(now)
      const debt: FinancialDebt = {
        ...debtMetadata,
        direction,
        title: title.trim(),
        counterparty: counterparty.trim(),
        principal: amount,
        originTransactionId: originMetadata.id,
        outstandingPrincipalMinorUnits: amount.minorUnits,
        openedOn,
        dueOn: dueOn || null,
        annualInterestBasisPoints: rate === null ? null : Math.round(rate * 100),
        totalFeeMinorUnits: 0,
        status: 'active',
        repayments: [],
        note: note.trim() || null
      }
      const origin: FinancialTransaction = {
        ...originMetadata,
        kind: direction === 'payable' ? 'income' : 'expense',
        amount,
        title: direction === 'payable' ? 'Borç alındı · ' + title.trim() : 'Borç verildi · ' + title.trim(),
        categoryId: null,
        accountId: account.id,
        destinationAccountId: null,
        occurredAt: localDateNoonIso(openedOn),
        note: note.trim() || null,
        debtAllocation: {
          debtId: debt.id,
          stage: 'origination',
          direction,
          principalMinorUnits: amount.minorUnits,
          interestMinorUnits: 0,
          feeMinorUnits: 0
        }
      }
      await onCreate(debt, origin)
      setShowCreate(false)
      setTitle(''); setCounterparty(''); setPrincipal(''); setNote(''); setDueOn(''); setInterestRate('')
      setMessage('Borç/alacak ve başlangıç hesap hareketi birlikte kaydedildi.')
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Borç kaydedilemedi.')
    } finally { setBusy(false) }
  }

  const postRepayment = async (debt: FinancialDebt, event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setMessage('')
    const account = cashAccounts.find(item => item.id === repaymentAccountId)
    if (!account || account.openingBalance.currency !== debt.principal.currency) { setMessage('Aynı para biriminde bir banka veya nakit hesabı seç.'); return }
    setBusy(true)
    try {
      const principalMoney = parseMoneyInput(repaymentPrincipal || '0', debt.principal.currency)
      const interestMoney = parseMoneyInput(repaymentInterest || '0', debt.principal.currency)
      const feeMoney = parseMoneyInput(repaymentFee || '0', debt.principal.currency)
      const total = principalMoney.minorUnits + interestMoney.minorUnits + feeMoney.minorUnits
      if (!Number.isSafeInteger(total) || total <= 0) throw new RangeError('Ödeme toplamı sıfırdan büyük olmalı.')
      if (principalMoney.minorUnits > debt.outstandingPrincipalMinorUnits) throw new RangeError('Anapara ödemesi kalan anaparayı aşamaz.')
      const remaining = debt.outstandingPrincipalMinorUnits - principalMoney.minorUnits
      const now = new Date()
      const repaymentMetadata = newRecordMetadata(now)
      const repayment: DebtRepayment = {
        transactionId: repaymentMetadata.id,
        amount: createMoney(total, debt.principal.currency),
        paidOn: repaymentDate,
        principalMinorUnits: principalMoney.minorUnits,
        interestMinorUnits: interestMoney.minorUnits,
        feeMinorUnits: feeMoney.minorUnits
      }
      const updatedDebt: FinancialDebt = {
        ...debt,
        updated_at: now.toISOString(),
        outstandingPrincipalMinorUnits: remaining,
        status: remaining === 0 ? 'settled' : 'active',
        totalFeeMinorUnits: debt.totalFeeMinorUnits + feeMoney.minorUnits,
        repayments: [...debt.repayments, repayment]
      }
      const transaction: FinancialTransaction = {
        ...repaymentMetadata,
        kind: debt.direction === 'payable' ? 'expense' : 'income',
        amount: repayment.amount,
        title: debt.direction === 'payable' ? 'Borç geri ödemesi · ' + debt.title : 'Alacak tahsilatı · ' + debt.title,
        categoryId: repaymentCategoryId || null,
        accountId: account.id,
        destinationAccountId: null,
        occurredAt: localDateNoonIso(repaymentDate),
        note: debt.counterparty,
        debtAllocation: {
          debtId: debt.id,
          stage: 'repayment',
          direction: debt.direction,
          principalMinorUnits: principalMoney.minorUnits,
          interestMinorUnits: interestMoney.minorUnits,
          feeMinorUnits: feeMoney.minorUnits
        }
      }
      await onRepay(updatedDebt, repayment, transaction)
      setRepayingDebtId('')
      setRepaymentPrincipal(''); setRepaymentInterest(''); setRepaymentFee(''); setRepaymentCategoryId('')
      setMessage(remaining === 0 ? 'Borç tamamen kapatıldı.' : 'Geri ödeme kaydedildi.')
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Geri ödeme kaydedilemedi.')
    } finally { setBusy(false) }
  }

  return <div className="debts-page">
    <div className="section-heading section-heading-top">
      <div><h2>Borçlar ve alacaklar</h2><p>Kart ekstrelerinden ayrı olarak, kişilere ve kurumlara olan borçlarını takip et.</p></div>
      <button className="primary-button" onClick={() => setShowCreate(value => !value)}><Plus size={16} /> Yeni kayıt</button>
    </div>
    <div className="stat-grid">
      <article className="stat-card"><div className="stat-icon expense"><ArrowUpRight size={18} /></div><span>Ödeyeceğin · TRY</span><strong>{formatMoney(createMoney(totalPayableTRY, 'TRY'))}</strong><small>Aktif borçların kalan anaparası</small></article>
      <article className="stat-card"><div className="stat-icon income"><ArrowDownLeft size={18} /></div><span>Tahsil edeceğin · TRY</span><strong>{formatMoney(createMoney(totalReceivableTRY, 'TRY'))}</strong><small>Aktif alacaklarının kalan anaparası</small></article>
    </div>
    {showCreate && <form className="entry-form" onSubmit={event => void createDebt(event)}>
      <div className="form-heading"><div><h3>Yeni borç veya alacak</h3><p>Başlangıçtaki gerçek para hareketi de hesap defterine kaydedilir.</p></div><button type="button" className="icon-button" onClick={() => setShowCreate(false)}><X size={17} /></button></div>
      <div className="kind-switch">
        <button type="button" className={direction === 'payable' ? 'selected expense-choice' : ''} onClick={() => setDirection('payable')}>Borç aldım</button>
        <button type="button" className={direction === 'receivable' ? 'selected income-choice' : ''} onClick={() => setDirection('receivable')}>Borç verdim</button>
      </div>
      <div className="form-row"><label>Kayıt adı<input value={title} onChange={event => setTitle(event.target.value)} placeholder="Örn. İhtiyaç kredisi" maxLength={80} required /></label><label>Kimden / kime<input value={counterparty} onChange={event => setCounterparty(event.target.value)} placeholder="Banka veya kişi" maxLength={80} required /></label></div>
      <div className="form-row"><label>Ana para<input inputMode="decimal" value={principal} onChange={event => setPrincipal(event.target.value)} placeholder="Örn. 50.000" required /></label><label>Para hareketinin hesabı<select value={originAccountId} onChange={event => setOriginAccountId(event.target.value)} required><option value="">Hesap seç</option>{cashAccounts.map(account => <option key={account.id} value={account.id}>{account.name} · {account.openingBalance.currency}</option>)}</select></label></div>
      <div className="form-row"><label>Başlangıç tarihi<input type="date" value={openedOn} onChange={event => setOpenedOn(event.target.value)} required /></label><label>Son ödeme / tahsilat tarihi<input type="date" value={dueOn} onChange={event => setDueOn(event.target.value)} /></label></div>
      <div className="form-row"><label>Yıllık faiz oranı (%)<input inputMode="decimal" value={interestRate} onChange={event => setInterestRate(event.target.value)} placeholder="Bilmiyorsan boş bırak" /></label><label>Not<input value={note} onChange={event => setNote(event.target.value)} maxLength={300} placeholder="İsteğe bağlı" /></label></div>
      <div className="form-actions"><button type="button" className="secondary-button" onClick={() => setShowCreate(false)}>Vazgeç</button><button className="primary-button" type="submit" disabled={busy || cashAccounts.length === 0}>{busy ? 'Kaydediliyor…' : 'Borç kaydını oluştur'}</button></div>
    </form>}
    {message && <p className="budget-note" role="status">{message}</p>}
    <div className="section-heading"><div><h2>Kayıtlı borçlar</h2><p>Anapara bakiyesi ve geri ödeme geçmişi</p></div></div>
    {debts.length === 0 ? <div className="empty-state"><div className="empty-icon"><ArrowLeftRight size={21} /></div><b>Henüz borç veya alacak kaydı yok</b><span>Bir kredi, kişisel borç veya verdiğin parayı eklediğinde burada takip edebilirsin.</span></div> :
      <div className="debts-list">{[...debts].sort((a,b) => (a.dueOn ?? '9999-12-31').localeCompare(b.dueOn ?? '9999-12-31')).map(debt => <article className="panel-card debt-card" key={debt.id}>
        <div className="panel-title"><div><h3>{debt.title}</h3><p>{debt.counterparty} · {debt.direction === 'payable' ? 'Ödenecek borç' : 'Tahsil edilecek alacak'} · {debt.status === 'settled' ? 'Kapandı' : 'Aktif'}</p></div><strong>{formatMoney(createMoney(debt.outstandingPrincipalMinorUnits, debt.principal.currency))}</strong></div>
        <div className="budget-note">Başlangıç: {formatMoney(debt.principal)} · Açılış: {debt.openedOn}{debt.dueOn ? ' · Vade: ' + debt.dueOn : ''}{debt.annualInterestBasisPoints !== null ? ' · Yıllık faiz: %' + (debt.annualInterestBasisPoints / 100).toLocaleString('tr-TR') : ''}</div>
        {debt.status === 'active' && debt.annualInterestBasisPoints !== null && <div className="debt-interest-estimate">
          <div><span>Bugüne kadar tahmini birikmiş faiz</span><b>{formatMoney(calculateDebtInterestAccrued(debt, localDateString()))}</b></div>
          {debt.dueOn && debt.dueOn >= localDateString() && <div><span>Vade gününe tahmini faiz</span><b>{formatMoney(calculateDebtInterestAccrued(debt, debt.dueOn))}</b></div>}
          <small>Basit faiz tahminidir; son ödeme tarihinden sonra kalan anapara üzerinden hesaplanır. Sözleşmedeki bileşik faiz, ödeme planı ve banka masraflarının yerine geçmez.</small>
        </div>}
        {debt.status === 'active' && debt.annualInterestBasisPoints !== null && <details className="debt-amortization">
          <summary>Ödeme planı tahmini</summary>
          <div className="form-row debt-schedule-controls"><label>İlk taksit tarihi<input type="date" value={scheduleFirstPaymentOn} onChange={event => setScheduleFirstPaymentOn(event.target.value)} /></label><label>Aylık taksit sayısı
            <input type="number" min="1" max="600" step="1" value={scheduleMonths} onChange={event => setScheduleMonths(event.target.value)} />
          </label></div>
          {(() => {
            try {
              const schedule = buildDebtAmortizationSchedule(debt, Number(scheduleMonths), scheduleFirstPaymentOn)
              return <div className="debt-schedule-table"><div className="debt-schedule-row debt-schedule-head"><span># / Tarih</span><span>Taksit</span><span>Anapara</span><span>Faiz</span><span>Kalan</span></div>{schedule.map(row => <div className="debt-schedule-row" key={row.installmentNumber}><span>{row.installmentNumber} · {row.dueOn}</span><b>{formatMoney(row.payment)}</b><span>{formatMoney(row.principal)}</span><span>{formatMoney(row.interest)}</span><span>{formatMoney(row.remainingPrincipal)}</span></div>)}</div>
            } catch (cause) {
              return <p className="budget-note">{cause instanceof Error ? cause.message : 'Bu koşullarda ödeme planı hesaplanamadı.'}</p>
            }
          })()}
          <small>Yaklaşık eşit aylık taksit; nominal yıllık faiz / 12 ve yuvarlanmış en küçük para birimleri kullanılır. Sözleşme faizi, vergi, sigorta ve masrafları içermez. Gerçek ödeme olarak kaydedilmez.</small>
        </details>}
        {debt.repayments.length > 0 && <details className="debt-history"><summary>{debt.repayments.length} geri ödeme / tahsilat kaydı</summary>{debt.repayments.map(item => <div className="forecast-event-list" key={item.transactionId}><div><span>{item.paidOn}</span><b>{formatMoney(item.amount)}</b><strong>Anapara {formatMoney(createMoney(item.principalMinorUnits, item.amount.currency))} · Faiz/masraf {formatMoney(createMoney(item.interestMinorUnits + item.feeMinorUnits, item.amount.currency))}</strong></div></div>)}</details>}
        {debt.status === 'active' && <button className="secondary-button" onClick={() => { setRepayingDebtId(repayingDebtId === debt.id ? '' : debt.id); setRepaymentDate(localDateString()); setRepaymentPrincipal(''); setRepaymentInterest(''); setRepaymentFee('') }}>{debt.direction === 'payable' ? 'Geri ödeme kaydet' : 'Tahsilat kaydet'}</button>}
        {repayingDebtId === debt.id && <form className="entry-form" onSubmit={event => void postRepayment(debt, event)}>
          <div className="form-heading"><div><h3>{debt.direction === 'payable' ? 'Borç geri ödemesi' : 'Alacak tahsilatı'}</h3><p>Kalan anapara: {formatMoney(createMoney(debt.outstandingPrincipalMinorUnits, debt.principal.currency))}</p></div><button type="button" className="icon-button" onClick={() => setRepayingDebtId('')}><X size={17} /></button></div>
          <div className="form-row"><label>Anapara<input inputMode="decimal" value={repaymentPrincipal} onChange={event => setRepaymentPrincipal(event.target.value)} placeholder="0,00" required /></label><label>Faiz<input inputMode="decimal" value={repaymentInterest} onChange={event => setRepaymentInterest(event.target.value)} placeholder="0,00" /></label><label>Masraf<input inputMode="decimal" value={repaymentFee} onChange={event => setRepaymentFee(event.target.value)} placeholder="0,00" /></label></div>
          <div className="form-row"><label>Kategori (faiz/masraf için)<select value={repaymentCategoryId} onChange={event => setRepaymentCategoryId(event.target.value)}><option value="">Kategorisiz</option>{categories.filter(category => category.deleted_at === null && category.archivedAt === null && category.kind === (debt.direction === 'payable' ? 'expense' : 'income')).map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label>Hesap<select value={repaymentAccountId} onChange={event => setRepaymentAccountId(event.target.value)} required><option value="">Hesap seç</option>{cashAccounts.filter(account => account.openingBalance.currency === debt.principal.currency).map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label><label>İşlem tarihi<input type="date" value={repaymentDate} onChange={event => setRepaymentDate(event.target.value)} required /></label></div>
          <p className="budget-note">Anapara gelir/gider sayılmaz. Yalnızca faiz ve masraf istatistiklere gider; toplam para hareketi hesap bakiyene tam olarak yansır.</p>
          <div className="form-actions"><button type="button" className="secondary-button" onClick={() => setRepayingDebtId('')}>Vazgeç</button><button className="primary-button" type="submit" disabled={busy}>{busy ? 'Kaydediliyor…' : 'Hareketi kaydet'}</button></div>
        </form>}
      </article>)}</div>}
    <p className="budget-note">Faiz tahakkuku ve ödeme planları tahmindir; sözleşmeye dayalı otomatik tahsilat yapılmaz. Borç kaydı, bağlantılı hesap hareketleri ve net varlık geçmişini korumak için silinmez; geri ödemelerle kapatılır.</p>
  </div>
}
