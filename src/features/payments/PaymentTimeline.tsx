import { useEffect, useMemo, useState } from 'react'
import type { FinancialAccount } from '../../domain/account'
import type { FinancialDebt } from '../../domain/debt'
import type { FinancialObligation } from '../../domain/obligation'
import type { RecurringForecastOccurrence } from '../../domain/recurring-transaction'
import type { FinancialTransaction } from '../../domain/transaction'
import { formatMoney } from '../../domain/money'
import { buildPaymentTimeline, type PaymentTimelineItem } from '../../domain/payment-timeline'
import { IndexedDbCardStatementRepository } from '../../infrastructure/database/card-statement-repository'
import { localDateString } from '../../domain/date'

interface Props {
  accounts: FinancialAccount[]
  obligations: FinancialObligation[]
  debts: FinancialDebt[]
  transactions: FinancialTransaction[]
  recurring: RecurringForecastOccurrence[]
}

const statementsRepository = new IndexedDbCardStatementRepository()

function statusLabel(item: PaymentTimelineItem): string {
  if (item.status === 'paid') return 'Ödendi'
  if (item.status === 'overdue') return 'Gecikmiş'
  if (item.status === 'forecast') return 'Tahmin'
  return 'Bekliyor'
}

export function PaymentTimeline({ accounts, obligations, debts, transactions, recurring }: Props) {
  const [statements, setStatements] = useState<Awaited<ReturnType<typeof statementsRepository.findAll>>>([])
  useEffect(() => {
    let active = true
    void statementsRepository.findAll().then(rows => { if (active) setStatements(rows) }).catch(() => {
      if (active) setStatements([])
    })
    return () => { active = false }
  }, [accounts, obligations, debts, transactions])

  const items = useMemo(() => buildPaymentTimeline({
    accounts, obligations, debts, transactions, recurring, statements, today: localDateString()
  }), [accounts, obligations, debts, transactions, recurring, statements])
  const grouped = useMemo(() => {
    const groups = new Map<string, PaymentTimelineItem[]>()
    for (const item of items) {
      const list = groups.get(item.date) ?? []
      list.push(item)
      groups.set(item.date, list)
    }
    return [...groups.entries()]
  }, [items])

  return <section className="payment-timeline">
    <div className="section-heading section-heading-top">
      <div><h2>Ödeme takvimi</h2><p>Borç, ekstre, taksit, manuel ve tekrarlayan ödemeler tek kronolojide.</p></div>
      <span className="tool-count">{items.filter(item => item.status === 'upcoming' || item.status === 'overdue').length} bekleyen</span>
    </div>
    {items.length === 0 ? <div className="empty-state"><b>Takvimde kayıt yok</b><span>Ödeme, borç, taksit veya tekrar planı eklediğinde burada tarih sırasıyla görünür.</span></div> :
      <div className="payment-timeline-list">{grouped.map(([date, dayItems]) => <section className="payment-timeline-day" key={date}>
        <h3>{new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(date + 'T12:00:00'))}</h3>
        {dayItems.map(item => <article className="payment-timeline-item" key={item.id}>
          <div className="payment-timeline-copy">
            <b>{item.title}</b>
            <span>{item.subtitle}{item.accountName ? ' · ' + item.accountName : ''}</span>
          </div>
          <strong>{formatMoney(item.amount)}</strong>
          <span className={'payment-timeline-status status-' + item.status}>{statusLabel(item)}</span>
        </article>)}
      </section>)}</div>}
    <p className="budget-note">Bu takvim farklı kayıt türlerini tek yerde gösterir; aynı ödeme için yeni borç veya işlem oluşturmaz. Ekstre asgari tutarı, taksit kalanları ve gerçekleşmiş borç ödemeleri kaynak kayıtlarından hesaplanır.</p>
  </section>
}
