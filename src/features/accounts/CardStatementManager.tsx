import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { createMoney, formatMoney, getCurrencyFractionDigits, parseMoneyInput } from '../../domain/money'
import { newRecordMetadata } from '../../domain/record'
import { newRecordMetadata } from '../../domain/record'
import type { FinancialAccount } from '../../domain/account'
import type { FinancialTransaction } from '../../domain/transaction'
import type { CardStatementDebtKind, CardStatementRecord } from '../../domain/card-statement-record'
import { calculateCardStatementBalance } from '../../domain/card-statement'
import { getCardStatementPaidMinorUnits, getCardStatementRemainingMinorUnits } from '../../domain/card-statement-record'
import { IndexedDbCardStatementRepository } from '../../infrastructure/database/card-statement-repository'

const repository = new IndexedDbCardStatementRepository()

interface Props {
  account: FinancialAccount
  transactions: FinancialTransaction[]
}

export function CardStatementManager({ account, transactions }: Props) {
  const [statements, setStatements] = useState<CardStatementRecord[]>([])
  const [closingDate, setClosingDate] = useState('')
  const [paymentDueDate, setPaymentDueDate] = useState('')
  const [statementBalance, setStatementBalance] = useState('')
  const [minimumDue, setMinimumDue] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [selectedPayments, setSelectedPayments] = useState<Record<string, string>>({})
  const [selectedPaymentAmounts, setSelectedPaymentAmounts] = useState<Record<string, string>>({})
  const [otherDebtDrafts, setOtherDebtDrafts] = useState<Record<string, { title: string; kind: CardStatementDebtKind; amount: string }>>({})

  async function reload() {
    setStatements(await repository.findByAccount(account.id))
  }

  useEffect(() => {
    let alive = true
    void repository.findByAccount(account.id).then(rows => { if (alive) setStatements(rows) })
    return () => { alive = false }
  }, [account.id])

  const allocatedAmounts = useMemo(() => {
    const totals = new Map<string, number>()
    for (const statement of statements) for (const payment of statement.payments) totals.set(payment.transactionId, (totals.get(payment.transactionId) ?? 0) + payment.amountMinorUnits)
    return totals
  }, [statements])
  const availablePayments = transactions.filter(item =>
    item.deleted_at === null && item.kind === 'transfer' &&
    item.destinationAccountId === account.id && item.amount.currency === account.openingBalance.currency &&
    (allocatedAmounts.get(item.id) ?? 0) < item.amount.minorUnits
  ).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setMessage('')
    try {
      const balance = parseMoneyInput(statementBalance, account.openingBalance.currency)
      const minimum = parseMoneyInput(minimumDue, account.openingBalance.currency)
      if (balance.minorUnits < 0 || minimum.minorUnits < 0 || minimum.minorUnits > balance.minorUnits) {
        throw new TypeError('Asgari ödeme sıfırın altında veya ekstre borcundan büyük olamaz.')
      }
      const existing = statements.find(item => item.closingDate === closingDate)
      const now = new Date().toISOString()
      const record: CardStatementRecord = {
        ...(existing ?? newRecordMetadata()),
        accountId: account.id,
        currency: account.openingBalance.currency,
        closingDate,
        paymentDueDate,
        statementBalanceMinorUnits: balance.minorUnits,
        actualMinimumPaymentMinorUnits: minimum.minorUnits,
        payments: existing?.payments ?? [],
        updated_at: now
      }
      await repository.save(record)
      setStatementBalance('')
      setMinimumDue('')
      await reload()
      setMessage('Bankanın bildirdiği ekstre kaydedildi.')
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Ekstre kaydedilemedi.')
    } finally {
      setBusy(false)
    }
  }

  async function reconcile(statement: CardStatementRecord) {
    const id = selectedPayments[statement.id]
    const payment = transactions.find(item => item.id === id)
    if (!payment) return
    setBusy(true)
    setMessage('')
    try {
      const amount = parseMoneyInput(selectedPaymentAmounts[statement.id] ?? '', statement.currency)
      await repository.reconcilePayment(statement.id, payment, amount.minorUnits)
      await reload()
      setSelectedPayments(current => ({ ...current, [statement.id]: '' }))
      setSelectedPaymentAmounts(current => ({ ...current, [statement.id]: '' }))
      setMessage('Geri ödeme, ekstreyle mutabık kılındı. Hesap bakiyesi zaten defter transferinden hesaplanır; ikinci kez düşülmez.')
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Ödeme mutabakatı yapılamadı.')
    } finally {
      setBusy(false)
    }
  }


  async function unreconcile(statement: CardStatementRecord, transactionId: string) {
    setBusy(true)
    setMessage('')
    try {
      await repository.unreconcilePayment(statement.id, transactionId)
      await reload()
      setMessage('Ekstre eşleşmesi kaldırıldı. Geri ödeme işlemi hesap defterinde duruyor.')
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Ekstre eşleşmesi kaldırılamadı.')
    } finally {
      setBusy(false)
    }
  }

  function updateOtherDebtDraft(statementId: string, patch: Partial<{ title: string; kind: CardStatementDebtKind; amount: string }>) {
    setOtherDebtDrafts(current => ({
      ...current,
      [statementId]: { title: '', kind: 'other', amount: '', ...current[statementId], ...patch }
    }))
  }

  async function addOtherDebt(statement: CardStatementRecord) {
    const draft = otherDebtDrafts[statement.id] ?? { title: '', kind: 'other' as const, amount: '' }
    setBusy(true)
    setMessage('')
    try {
      const amount = parseMoneyInput(draft.amount, statement.currency)
      if (!draft.title.trim()) throw new TypeError('Borç kalemi için açıklama gerekli.')
      if (amount.minorUnits <= 0) throw new TypeError('Borç kalemi tutarı sıfırdan büyük olmalı.')
      await repository.save({
        ...statement,
        otherDebtItems: [...(statement.otherDebtItems ?? []), {
          id: newRecordMetadata().id,
          title: draft.title.trim(),
          kind: draft.kind,
          amountMinorUnits: amount.minorUnits
        }],
        updated_at: new Date().toISOString()
      })
      updateOtherDebtDraft(statement.id, { title: '', amount: '' })
      await reload()
      setMessage('Diğer kart borcu ekstre toplamının içindeki kalem olarak kaydedildi.')
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Borç kalemi kaydedilemedi.')
    } finally {
      setBusy(false)
    }
  }

  async function removeOtherDebt(statement: CardStatementRecord, itemId: string) {
    setBusy(true)
    setMessage('')
    try {
      await repository.save({
        ...statement,
        otherDebtItems: (statement.otherDebtItems ?? []).filter(item => item.id !== itemId),
        updated_at: new Date().toISOString()
      })
      await reload()
      setMessage('Borç kalemi kaldırıldı; banka ekstresinin toplam tutarı değişmedi.')
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Borç kalemi kaldırılamadı.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="card-statement-manager">
    <details>
      <summary>Gerçek ekstre kaydı ve ödeme mutabakatı</summary>
      <p className="field-hint">Bankanın ekstrede bildirdiği tutarları buraya gir. Bu kayıt kart borcunu değiştirmez; yalnızca gerçek ekstre bilgisini ve mevcut geri ödeme transferlerini eşleştirir.</p>
      <form className="entry-form compact-form" onSubmit={save}>
        <div className="form-row">
          <label>Ekstre kesim tarihi<input type="date" value={closingDate} onChange={event => setClosingDate(event.target.value)} required /></label>
          <label>Son ödeme tarihi<input type="date" value={paymentDueDate} onChange={event => setPaymentDueDate(event.target.value)} min={closingDate || undefined} required /></label>
        </div>
        <div className="form-row">
          <label>Bankanın bildirdiği ekstre borcu<input inputMode="decimal" value={statementBalance} onChange={event => setStatementBalance(event.target.value)} placeholder="0,00" required /></label>
          <label>Gerçek asgari ödeme<input inputMode="decimal" value={minimumDue} onChange={event => setMinimumDue(event.target.value)} placeholder="0,00" required /></label>
        </div>
        <button className="primary-button" type="submit" disabled={busy}>Ekstreyi kaydet</button>
      </form>
      {statements.length > 0 && <div className="card-statement-records">{statements.map(statement => {
        const paid = getCardStatementPaidMinorUnits(statement)
        const remaining = getCardStatementRemainingMinorUnits(statement)
        const ledgerBalance = calculateCardStatementBalance(account, transactions, statement.closingDate)
        const balanceDifference = statement.statementBalanceMinorUnits - ledgerBalance
        const choices = availablePayments.filter(item => item.occurredAt.slice(0, 10) >= statement.closingDate).map(item => ({ item, available: item.amount.minorUnits - (allocatedAmounts.get(item.id) ?? 0) })).filter(choice => choice.available > 0)
        return <article className="card-statement-record" key={statement.id}>
          <div className="card-statement-record-heading"><b>{statement.closingDate} ekstresi</b><span>Son ödeme {statement.paymentDueDate}</span></div>
          <div className="card-statement-record-values">
            <span>Ekstre borcu <b>{formatMoney(createMoney(statement.statementBalanceMinorUnits, statement.currency))}</b></span>
            <span>Gerçek asgari <b>{formatMoney(createMoney(statement.actualMinimumPaymentMinorUnits, statement.currency))}</b></span>
            <span>Mutabık ödeme <b>{formatMoney(createMoney(paid, statement.currency))}</b></span>
            <span>Kalan borç <b>{formatMoney(createMoney(remaining, statement.currency))}</b></span>
            <span>Asgari için kalan <b>{formatMoney(createMoney(Math.max(0, statement.actualMinimumPaymentMinorUnits - paid), statement.currency))}</b></span>
            <span>COMPOUND defter bakiyesi <b>{formatMoney(createMoney(Math.abs(ledgerBalance), statement.currency))}</b></span>
            <span>Banka–defter farkı <b>{balanceDifference === 0 ? 'Uyumlu' : (balanceDifference > 0 ? '+' : '−') + formatMoney(createMoney(Math.abs(balanceDifference), statement.currency))}</b></span>
          </div>
          <div className="card-statement-debts">
            <b>Ekstre içindeki diğer borç kalemleri</b>
            <small>Bu kalemler bankanın bildirdiği ekstre borcunun içindedir; toplam borca ikinci kez eklenmez.</small>
            {(statement.otherDebtItems ?? []).map(item => <div className="card-statement-payment" key={item.id}>
              <small>{item.title} · {item.kind === 'installment' ? 'Taksit' : item.kind === 'cash-advance' ? 'Nakit avans' : item.kind === 'fee' ? 'Ücret' : item.kind === 'interest' ? 'Faiz' : 'Diğer'} · {formatMoney(createMoney(item.amountMinorUnits, statement.currency))}</small>
              <button type="button" className="subtle-button" disabled={busy} onClick={() => void removeOtherDebt(statement, item.id)}>Kaldır</button>
            </div>)}
            <small>Kalemlendirilmemiş ekstre bakiyesi: {formatMoney(createMoney(statement.statementBalanceMinorUnits - (statement.otherDebtItems ?? []).reduce((sum, item) => sum + item.amountMinorUnits, 0), statement.currency))}</small>
            <div className="card-statement-reconcile">
              <input aria-label="Diğer borç açıklaması" placeholder="Örn. Nakit avans" value={(otherDebtDrafts[statement.id] ?? { title: '', kind: 'other' as const, amount: '' }).title} onChange={event => updateOtherDebtDraft(statement.id, { title: event.target.value })} />
              <select aria-label="Borç türü" value={(otherDebtDrafts[statement.id] ?? { title: '', kind: 'other' as const, amount: '' }).kind} onChange={event => updateOtherDebtDraft(statement.id, { kind: event.target.value as CardStatementDebtKind })}>
                <option value="installment">Taksit</option><option value="cash-advance">Nakit avans</option><option value="fee">Ücret</option><option value="interest">Faiz</option><option value="other">Diğer</option>
              </select>
              <input inputMode="decimal" aria-label="Diğer borç tutarı" placeholder="Tutar" value={(otherDebtDrafts[statement.id] ?? { title: '', kind: 'other' as const, amount: '' }).amount} onChange={event => updateOtherDebtDraft(statement.id, { amount: event.target.value })} />
              <button type="button" className="secondary-button" disabled={busy || !(otherDebtDrafts[statement.id]?.title.trim()) || !(otherDebtDrafts[statement.id]?.amount)} onClick={() => void addOtherDebt(statement)}>Borç kalemi ekle</button>
            </div>
          </div>
          {statement.payments.map(payment => {
            const tx = transactions.find(item => item.id === payment.transactionId)
            return <div className="card-statement-payment" key={payment.transactionId}><small>✓ {tx?.title ?? 'Geri ödeme'} · {payment.paidAt.slice(0, 10)} · {formatMoney(createMoney(payment.amountMinorUnits, statement.currency))}</small><button type="button" className="subtle-button" disabled={busy} onClick={() => void unreconcile(statement, payment.transactionId)}>Eşleşmeyi kaldır</button></div>
          })}
          {remaining > 0 && choices.length > 0 && <div className="card-statement-reconcile">
            <select value={selectedPayments[statement.id] ?? ''} onChange={event => {
              const id = event.target.value
              setSelectedPayments(current => ({ ...current, [statement.id]: id }))
              const choice = choices.find(item => item.item.id === id)
              if (choice) {
                const digits = getCurrencyFractionDigits(statement.currency)
                setSelectedPaymentAmounts(current => ({ ...current, [statement.id]: (Math.min(choice.available, remaining) / (10 ** digits)).toFixed(digits).replace('.', ',') }))
              } else setSelectedPaymentAmounts(current => ({ ...current, [statement.id]: '' }))
            }}>
              <option value="">Karta yapılmış geri ödemeyi seç</option>
              {choices.map(({ item, available }) => <option key={item.id} value={item.id}>{item.occurredAt.slice(0, 10)} · {item.title} · Kullanılabilir {formatMoney(createMoney(available, statement.currency))}</option>)}
            </select>
            <input inputMode="decimal" aria-label="Bu ekstreye ayrılacak geri ödeme tutarı" placeholder="Bu ekstreye ayrılacak tutar" value={selectedPaymentAmounts[statement.id] ?? ''} onChange={event => setSelectedPaymentAmounts(current => ({ ...current, [statement.id]: event.target.value }))} />
            <button type="button" className="secondary-button" disabled={busy || !selectedPayments[statement.id] || !selectedPaymentAmounts[statement.id]} onClick={() => void reconcile(statement)}>Tutarı eşleştir</button>
          </div>}
        </article>
      })}</div>}
      {message && <p className="field-hint" role="status">{message}</p>}
    </details>
  </section>
}
