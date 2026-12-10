import { useMemo } from 'react'
import type { FinancialTransaction } from '../../domain/transaction'
import type { FinancialCategory } from '../../domain/category'
import { createMoney, formatMoney } from '../../domain/money'
import { localMonthKey } from '../../domain/date'

interface StatisticsPanelProps {
  transactions: FinancialTransaction[]
  categories: FinancialCategory[]
}

const monthLabel = (key: string) => new Intl.DateTimeFormat('tr-TR', { month: 'short' }).format(new Date(key + '-01T12:00:00'))

export function StatisticsPanel({ transactions, categories }: StatisticsPanelProps) {
  const stats = useMemo(() => {
    const now = new Date()
    const monthKeys = Array.from({ length: 6 }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth() - (5 - index), 1, 12)
      return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0')
    })
    const valid = transactions.filter(item => item.deleted_at === null && item.kind !== 'transfer' && item.amount.currency === 'TRY')
    const monthly = monthKeys.map(month => {
      const rows = valid.filter(item => localMonthKey(new Date(item.occurredAt)) === month)
      return {
        month,
        income: rows.filter(item => item.kind === 'income').reduce((sum, item) => sum + item.amount.minorUnits, 0),
        expense: rows.filter(item => item.kind === 'expense').reduce((sum, item) => sum + item.amount.minorUnits, 0)
      }
    })
    const currentMonth = monthly[monthly.length - 1]
    const buildCategoryRows = (kind: 'income' | 'expense') => {
      const totals = new Map<string, number>()
      for (const item of valid) {
        if (item.kind !== kind || localMonthKey(new Date(item.occurredAt)) !== monthKeys[5]) continue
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
      return [...totals.entries()].map(([id, amount]) => ({
        id,
        name: id === 'uncategorized' ? 'Kategorisiz' : categories.find(category => category.id === id)?.name ?? 'Silinmiş kategori',
        color: id === 'uncategorized' ? '#87948a' : categories.find(category => category.id === id)?.color ?? '#87948a',
        amount
      })).sort((a, b) => b.amount - a.amount)
    }
    const categoryRows = buildCategoryRows('expense')
    const incomeCategoryRows = buildCategoryRows('income')
    const totalExpense = categoryRows.reduce((sum, item) => sum + item.amount, 0)
    const totalIncome = currentMonth.income
    const totalIncomeByCategory = incomeCategoryRows.reduce((sum, item) => sum + item.amount, 0)
    const savingsRate = currentMonth.income > 0 ? (currentMonth.income - currentMonth.expense) / currentMonth.income * 100 : null
    const maxMonthly = Math.max(1, ...monthly.flatMap(item => [item.income, item.expense]))
    return { monthly, categoryRows, incomeCategoryRows, totalExpense, totalIncome, totalIncomeByCategory, savingsRate, net: totalIncome - currentMonth.expense, maxMonthly, monthLabel: monthLabel(monthKeys[5]) }
  }, [transactions, categories])

  const makeGradient = (rows: typeof stats.categoryRows, total: number) => {
    let cumulative = 0
    return rows.length
      ? 'conic-gradient(' + rows.map(item => {
          const start = cumulative
          cumulative += total ? item.amount / total * 100 : 0
          return item.color + ' ' + start + '% ' + cumulative + '%'
        }).join(', ') + ')'
      : 'conic-gradient(#29342d 0% 100%)'
  }
  const expenseGradient = makeGradient(stats.categoryRows, stats.totalExpense)
  const incomeGradient = makeGradient(stats.incomeCategoryRows, stats.totalIncomeByCategory)


  return <div className="statistics-dashboard">
    <section className="statistics-kpis">
      <article className="statistics-kpi"><span>BU AY GELİR</span><strong className="amount-positive">{formatMoney(createMoney(stats.totalIncome, 'TRY'))}</strong><small>Kaydedilmiş gelirler</small></article>
      <article className="statistics-kpi"><span>BU AY GİDER</span><strong className="amount-negative">{formatMoney(createMoney(stats.monthly[5].expense, 'TRY'))}</strong><small>Kategorilere dağılımı aşağıda</small></article>
      <article className="statistics-kpi"><span>NET NAKİT AKIŞI</span><strong>{formatMoney(createMoney(stats.net, 'TRY'))}</strong><small>Gelir − gider · transfer hariç</small></article>
      <article className="statistics-kpi"><span>TASARRUF ORANI</span><strong>{stats.savingsRate === null ? '—' : '%' + stats.savingsRate.toFixed(1).replace('.', ',')}</strong><small>{stats.savingsRate === null ? 'Gelir kaydı gerekli' : 'Gelirin giderlerden sonra kalan payı'}</small></article>
    </section>

    <div className="statistics-rings-grid">
      <section className="panel-card statistics-category-panel">
        <div className="panel-title"><div><h2>Gider dağılımı</h2><p>{stats.monthLabel} · TRY · Kategori bazında</p></div><strong>{formatMoney(createMoney(stats.totalExpense, 'TRY'))}</strong></div>
        {stats.totalExpense > 0 ? <div className="statistics-category-layout">
          <div className="statistics-donut" style={{ background: expenseGradient }}><div><strong>{formatMoney(createMoney(stats.totalExpense, 'TRY'))}</strong><span>Toplam gider</span></div></div>
          <div className="statistics-legend">{stats.categoryRows.map(item => <div className="statistics-legend-row" key={item.id}><span className="statistics-dot" style={{ background: item.color }} /><span>{item.name}</span><strong>{formatMoney(createMoney(item.amount, 'TRY'))}</strong><small>%{(item.amount / stats.totalExpense * 100).toFixed(1).replace('.', ',')}</small></div>)}</div>
        </div> : <div className="statistics-empty">Bu ay gider kaydı bulunmuyor.</div>}
      </section>
      <section className="panel-card statistics-category-panel">
        <div className="panel-title"><div><h2>Gelir dağılımı</h2><p>{stats.monthLabel} · TRY · Kategori bazında</p></div><strong>{formatMoney(createMoney(stats.totalIncomeByCategory, 'TRY'))}</strong></div>
        {stats.totalIncomeByCategory > 0 ? <div className="statistics-category-layout">
          <div className="statistics-donut" style={{ background: incomeGradient }}><div><strong>{formatMoney(createMoney(stats.totalIncomeByCategory, 'TRY'))}</strong><span>Toplam gelir</span></div></div>
          <div className="statistics-legend">{stats.incomeCategoryRows.map(item => <div className="statistics-legend-row" key={item.id}><span className="statistics-dot" style={{ background: item.color }} /><span>{item.name}</span><strong>{formatMoney(createMoney(item.amount, 'TRY'))}</strong><small>%{(item.amount / stats.totalIncomeByCategory * 100).toFixed(1).replace('.', ',')}</small></div>)}</div>
        </div> : <div className="statistics-empty">Bu ay gelir kaydı bulunmuyor.</div>}
      </section>
    </div>

    <section className="panel-card statistics-trend-panel">
      <div className="panel-title"><div><h2>Gelir ve gider eğilimi</h2><p>Son 6 ay · TRY · Transferler hariç</p></div></div>
      <div className="statistics-bars">
        {stats.monthly.map(item => <div className="statistics-month" key={item.month}>
          <div className="statistics-bar-pair">
            <div className="statistics-bar-column"><span className="statistics-bar income-bar" style={{ height: Math.max(item.income ? 3 : 0, item.income / stats.maxMonthly * 142) + 'px' }} /><small>{item.income ? formatMoney(createMoney(item.income, 'TRY')) : '—'}</small></div>
            <div className="statistics-bar-column"><span className="statistics-bar expense-bar" style={{ height: Math.max(item.expense ? 3 : 0, item.expense / stats.maxMonthly * 142) + 'px' }} /><small>{item.expense ? formatMoney(createMoney(item.expense, 'TRY')) : '—'}</small></div>
          </div>
          <b>{monthLabel(item.month)}</b>
        </div>)}
      </div>
      <div className="statistics-chart-legend"><span><i className="income-legend" /> Gelir</span><span><i className="expense-legend" /> Gider</span></div>
    </section>
    <p className="statistics-footnote">Bu görünüm yalnızca kaydedilmiş TRY işlemlerini kapsar. Döviz işlemleri, kur dönüşümü yapılmadığı için bu toplamlara karıştırılmaz. Kategori dağılımında bölünmüş işlemler kendi paylarıyla sayılır.</p>
  </div>
}
