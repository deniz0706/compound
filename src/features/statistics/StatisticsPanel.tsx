import { useMemo } from 'react'
import type { FinancialTransaction } from '../../domain/transaction'
import type { FinancialCategory } from '../../domain/category'
import { createMoney, formatMoney } from '../../domain/money'
import { localMonthKey } from '../../domain/date'
import { getRecognizedTransactionAmountMinorUnits } from '../../domain/transaction'

interface StatisticsPanelProps {
  transactions: FinancialTransaction[]
  categories: FinancialCategory[]
}

const monthLabel = (key: string) => new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric' }).format(new Date(key + '-01T12:00:00'))
const dateLabel = (value: string) => new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short' }).format(new Date(value))

export function StatisticsPanel({ transactions, categories }: StatisticsPanelProps) {
  const stats = useMemo(() => {
    const now = new Date()
    const monthKeys = Array.from({ length: 6 }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth() - (5 - index), 1, 12)
      return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0')
    })
    const valid = transactions.filter(item => item.deleted_at === null && item.kind !== 'transfer' && item.amount.currency === 'TRY')
    const currentRows = valid.filter(item => localMonthKey(new Date(item.occurredAt)) === monthKeys[5])
    const previousRows = valid.filter(item => localMonthKey(new Date(item.occurredAt)) === monthKeys[4])
    const sumKind = (rows: FinancialTransaction[], kind: 'income' | 'expense') =>
      rows.filter(item => item.kind === kind).reduce((sum, item) => sum + getRecognizedTransactionAmountMinorUnits(item), 0)
    const monthly = monthKeys.map(month => {
      const rows = valid.filter(item => localMonthKey(new Date(item.occurredAt)) === month)
      return { month, income: sumKind(rows, 'income'), expense: sumKind(rows, 'expense') }
    })
    const categoryTotals = (kind: 'income' | 'expense') => {
      const totals = new Map<string, number>()
      for (const item of currentRows) {
        if (item.kind !== kind) continue
        if (item.debtAllocation) {
          const id = item.categoryId ?? 'uncategorized'
          const amount = getRecognizedTransactionAmountMinorUnits(item)
          totals.set(id, (totals.get(id) ?? 0) + amount)
          continue
        }
        if (item.splits?.length) {
          for (const split of item.splits) {
            const id = split.categoryId ?? 'uncategorized'
            totals.set(id, (totals.get(id) ?? 0) + split.amountMinorUnits)
          }
        } else {
          const id = item.categoryId ?? 'uncategorized'
          totals.set(id, (totals.get(id) ?? 0) + item.amount.minorUnits)
        }
      }
      return [...totals.entries()].map(([id, amount]) => {
        const category = categories.find(candidate => candidate.id === id)
        return {
          id,
          name: id === 'uncategorized' ? 'Kategorisiz' : category?.name ?? 'Silinmiş kategori',
          color: category?.color ?? '#87948a',
          amount
        }
      }).sort((a, b) => b.amount - a.amount)
    }
    const expenseCategories = categoryTotals('expense')
    const incomeCategories = categoryTotals('income')
    const totalIncome = sumKind(currentRows, 'income')
    const totalExpense = sumKind(currentRows, 'expense')
    const previousExpense = sumKind(previousRows, 'expense')
    const previousIncome = sumKind(previousRows, 'income')
    const expenseTransactions = currentRows.filter(item => item.kind === 'expense' && getRecognizedTransactionAmountMinorUnits(item) > 0).sort((a, b) => getRecognizedTransactionAmountMinorUnits(b) - getRecognizedTransactionAmountMinorUnits(a))
    const incomeTransactions = currentRows.filter(item => item.kind === 'income' && getRecognizedTransactionAmountMinorUnits(item) > 0).sort((a, b) => getRecognizedTransactionAmountMinorUnits(b) - getRecognizedTransactionAmountMinorUnits(a))
    const topExpenseTitles = new Map<string, { title: string; amount: number; count: number; category: string }>()
    for (const item of expenseTransactions) {
      const key = item.title.trim().toLocaleLowerCase('tr-TR') || 'İsimsiz işlem'
      const existing = topExpenseTitles.get(key)
      const categoryName = categories.find(candidate => candidate.id === item.categoryId)?.name ?? 'Kategorisiz'
      topExpenseTitles.set(key, {
        title: existing?.title ?? item.title,
        amount: (existing?.amount ?? 0) + getRecognizedTransactionAmountMinorUnits(item),
        count: (existing?.count ?? 0) + 1,
        category: existing?.category ?? categoryName
      })
    }
    const repeatedSpending = [...topExpenseTitles.values()].sort((a, b) => b.amount - a.amount).slice(0, 5)
    const maxMonthly = Math.max(1, ...monthly.flatMap(item => [item.income, item.expense]))
    return {
      monthly, expenseCategories, incomeCategories, totalIncome, totalExpense,
      previousExpense, previousIncome, expenseTransactions, incomeTransactions,
      repeatedSpending, maxMonthly,
      savingsRate: totalIncome > 0 ? (totalIncome - totalExpense) / totalIncome * 100 : null,
      net: totalIncome - totalExpense,
      month: monthKeys[5],
      label: monthLabel(monthKeys[5])
    }
  }, [transactions, categories])

  const makeGradient = (rows: typeof stats.expenseCategories, total: number) => {
    let cumulative = 0
    return rows.length
      ? 'conic-gradient(' + rows.map(item => {
          const start = cumulative
          cumulative += total ? item.amount / total * 100 : 0
          return item.color + ' ' + start + '% ' + cumulative + '%'
        }).join(', ') + ')'
      : 'conic-gradient(#29342d 0% 100%)'
  }
  const expenseGradient = makeGradient(stats.expenseCategories, stats.totalExpense)
  const incomeGradient = makeGradient(stats.incomeCategories, stats.totalIncome)
  const changeLabel = (current: number, previous: number) => {
    if (previous === 0) return current > 0 ? 'Geçen ay 0 TL idi' : 'Geçen ayla aynı'
    const change = (current - previous) / previous * 100
    return (change > 0 ? '+' : '') + '%' + change.toFixed(0).replace('.', ',') + ' geçen aya göre'
  }

  return <div className="statistics-dashboard">
    <header className="statistics-intro">
      <div><span className="statistics-eyebrow">PARANIN HİKÂYESİ</span><h1>Bu ay paran nereye gitti?</h1><p>{stats.label} · Kaydettiğin işlemlerden oluşan kişisel özet</p></div>
    </header>

    <section className="statistics-kpis">
      <article className="statistics-kpi"><span>GELEN PARA</span><strong className="amount-positive">{formatMoney(createMoney(stats.totalIncome, 'TRY'))}</strong><small>{changeLabel(stats.totalIncome, stats.previousIncome)}</small></article>
      <article className="statistics-kpi"><span>ÇIKAN PARA</span><strong className="amount-negative">{formatMoney(createMoney(stats.totalExpense, 'TRY'))}</strong><small>{changeLabel(stats.totalExpense, stats.previousExpense)}</small></article>
      <article className="statistics-kpi"><span>ELİNDE KALAN</span><strong>{formatMoney(createMoney(stats.net, 'TRY'))}</strong><small>{stats.savingsRate === null ? 'Gelir kaydı bulunmuyor' : 'Gelirinin %' + stats.savingsRate.toFixed(1).replace('.', ',') + ' kadarı'}</small></article>
    </section>

    <section className="panel-card statistics-category-panel">
      <div className="panel-title"><div><h2>Harcamaların nereye dağıldı?</h2><p>Her kategorinin toplam gider içindeki payı</p></div><strong>{formatMoney(createMoney(stats.totalExpense, 'TRY'))}</strong></div>
      {stats.totalExpense > 0 ? <div className="statistics-category-layout">
        <div className="statistics-donut" style={{ background: expenseGradient }}><div><strong>{formatMoney(createMoney(stats.totalExpense, 'TRY'))}</strong><span>Bu ay çıkan</span></div></div>
        <div className="statistics-legend">{stats.expenseCategories.map(item => <div className="statistics-legend-row" key={item.id}><span className="statistics-dot" style={{ background: item.color }} /><span>{item.name}</span><strong>{formatMoney(createMoney(item.amount, 'TRY'))}</strong><small>%{(item.amount / stats.totalExpense * 100).toFixed(1).replace('.', ',')}</small></div>)}</div>
      </div> : <div className="statistics-empty">Bu ay gider kaydı yok. İşlem ekledikçe dağılım burada oluşacak.</div>}
    </section>

    <section className="panel-card statistics-detail-panel">
      <div className="panel-title"><div><h2>En çok para çıkan başlıklar</h2><p>Aynı isimle kaydettiğin işlemler bir arada</p></div></div>
      {stats.repeatedSpending.length ? <div className="statistics-ranked-list">{stats.repeatedSpending.map((item, index) => <div className="statistics-ranked-row" key={item.title.toLocaleLowerCase('tr-TR')}><span className="statistics-rank">{index + 1}</span><div className="statistics-ranked-main"><strong>{item.title || 'İsimsiz işlem'}</strong><small>{item.category} · {item.count} işlem</small></div><strong>{formatMoney(createMoney(item.amount, 'TRY'))}</strong></div>)}</div> : <div className="statistics-empty">Henüz harcama kaydı yok.</div>}
    </section>

    <section className="panel-card statistics-detail-panel">
      <div className="panel-title"><div><h2>Tek tek harcamaların</h2><p>En yüksek tutardan başlayarak · {stats.expenseTransactions.length} işlem</p></div></div>
      {stats.expenseTransactions.length ? <div className="statistics-transaction-list">{stats.expenseTransactions.slice(0, 12).map(item => {
        const category = categories.find(candidate => candidate.id === item.categoryId)
        return <div className="statistics-transaction-row" key={item.id}><div className="statistics-transaction-icon" style={{ background: (category?.color ?? '#87948a') + '22', color: category?.color ?? '#87948a' }}>↗</div><div className="statistics-ranked-main"><strong>{item.title || 'İsimsiz işlem'}</strong><small>{category?.name ?? 'Kategorisiz'} · {dateLabel(item.occurredAt)}</small></div><strong className="amount-negative">−{formatMoney(createMoney(getRecognizedTransactionAmountMinorUnits(item), 'TRY'))}</strong></div>
      })}</div> : <div className="statistics-empty">Harcamalarını kaydettiğinde burada hangi işlemle ne kadar harcadığını göreceksin.</div>}
      {stats.expenseTransactions.length > 12 ? <p className="statistics-footnote">En yüksek tutarlı 12 işlem gösteriliyor. Toplam {stats.expenseTransactions.length} gider kaydı var.</p> : null}
    </section>

    <section className="panel-card statistics-detail-panel">
      <div className="panel-title"><div><h2>Para nereden geldi?</h2><p>Bu ay kaydettiğin gelir kaynakları</p></div><strong>{formatMoney(createMoney(stats.totalIncome, 'TRY'))}</strong></div>
      {stats.incomeTransactions.length ? <div className="statistics-transaction-list">{stats.incomeTransactions.slice(0, 8).map(item => {
        const category = categories.find(candidate => candidate.id === item.categoryId)
        return <div className="statistics-transaction-row" key={item.id}><div className="statistics-transaction-icon income-transaction-icon">↙</div><div className="statistics-ranked-main"><strong>{item.title || 'İsimsiz gelir'}</strong><small>{category?.name ?? 'Kategorisiz'} · {dateLabel(item.occurredAt)}</small></div><strong className="amount-positive">+{formatMoney(createMoney(getRecognizedTransactionAmountMinorUnits(item), 'TRY'))}</strong></div>
      })}</div> : <div className="statistics-empty">Bu ay gelir kaydı yok.</div>}
    </section>

    <div className="statistics-rings-grid">
      <section className="panel-card statistics-category-panel">
        <div className="panel-title"><div><h2>Gelir kategorileri</h2><p>Gelirinin hangi türlerden oluştuğu</p></div></div>
        {stats.totalIncome > 0 ? <div className="statistics-category-layout">
          <div className="statistics-donut" style={{ background: incomeGradient }}><div><strong>{formatMoney(createMoney(stats.totalIncome, 'TRY'))}</strong><span>Toplam gelir</span></div></div>
          <div className="statistics-legend">{stats.incomeCategories.map(item => <div className="statistics-legend-row" key={item.id}><span className="statistics-dot" style={{ background: item.color }} /><span>{item.name}</span><strong>{formatMoney(createMoney(item.amount, 'TRY'))}</strong><small>%{(item.amount / stats.totalIncome * 100).toFixed(1).replace('.', ',')}</small></div>)}</div>
        </div> : <div className="statistics-empty">Gelir kategorileri burada görünecek.</div>}
      </section>
      <section className="panel-card statistics-trend-panel">
        <div className="panel-title"><div><h2>Son 6 ay</h2><p>Gelir ve gider karşılaştırması</p></div></div>
        <div className="statistics-bars">{stats.monthly.map(item => <div className="statistics-month" key={item.month}><div className="statistics-bar-pair"><div className="statistics-bar-column"><span className="statistics-bar income-bar" style={{ height: Math.max(item.income ? 3 : 0, item.income / stats.maxMonthly * 110) + 'px' }} /><small>{item.income ? formatMoney(createMoney(item.income, 'TRY')) : '—'}</small></div><div className="statistics-bar-column"><span className="statistics-bar expense-bar" style={{ height: Math.max(item.expense ? 3 : 0, item.expense / stats.maxMonthly * 110) + 'px' }} /><small>{item.expense ? formatMoney(createMoney(item.expense, 'TRY')) : '—'}</small></div></div><b>{new Intl.DateTimeFormat('tr-TR', { month: 'short' }).format(new Date(item.month + '-01T12:00:00'))}</b></div>)}</div>
        <div className="statistics-chart-legend"><span><i className="income-legend" /> Gelir</span><span><i className="expense-legend" /> Gider</span></div>
      </section>
    </div>
    <p className="statistics-footnote">Bu analiz, kaydedilmiş TRY işlemlerini kapsar. Transferler gelir veya gider sayılmaz. Döviz işlemleri kur dönüşümü yapılmadığı için ayrı tutulur. Bölünmüş işlemler kategori dağılımında kendi paylarıyla hesaplanır.</p>
  </div>
}
