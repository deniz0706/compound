import type { ReactNode } from 'react'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ChevronRight, CreditCard, Percent, Target } from 'lucide-react'
import { createMoney, formatMoney } from '../../domain/money'
import { calculateAccountBalance, type FinancialAccount } from '../../domain/account'
import { calculateCapitalGoalProgress, type CapitalGoal } from '../../domain/capital-goal'
import type { FinancialTransaction } from '../../domain/transaction'
import type { FinancialCategory } from '../../domain/category'
import type { useDashboardMetrics } from './useDashboardMetrics'
import type { buildFinancialInsights } from '../../domain/financial-insights'
import { TransactionRow } from '../transactions/TransactionRow'

type DashboardMetrics = ReturnType<typeof useDashboardMetrics>
type Insight = ReturnType<typeof buildFinancialInsights>[number]

interface OverviewPanelProps {
  metrics: DashboardMetrics
  accounts: FinancialAccount[]
  transactions: FinancialTransaction[]
  capitalGoals: CapitalGoal[]
  categories: FinancialCategory[]
  financialInsights: Insight[]
  recentTransactions: FinancialTransaction[]
  inAppReminders: { id: string; date: string; body: string }[]
  showInAppReminders: boolean
  onOpenTransactions: () => void
  onQuickExpense: () => void
  selectedBalanceAccountId: string
  onBalanceAccountChange: (accountId: string) => void
  onOpenGoals: () => void
  onDeleteTransaction: (id: string) => void
  onEditTransaction: (transaction: FinancialTransaction) => void
}

export function OverviewPanel({
  metrics, accounts, transactions, capitalGoals, categories, financialInsights,
  recentTransactions, inAppReminders, showInAppReminders,
  selectedBalanceAccountId, onBalanceAccountChange, onOpenTransactions, onQuickExpense, onOpenGoals, onDeleteTransaction, onEditTransaction
}: OverviewPanelProps) {
  const {
    consolidatedNetWorth, netWorth, totalCardDebt, tryPosition, monthIncome, monthExpense,
    monthSavingsRate, netWorthHistory, cashflowForecast, nextIncome, dailySpendable
  } = metrics

  const selectedBalanceAccount = accounts.find(account => account.id === selectedBalanceAccountId && account.archivedAt == null) ?? null
  const displayedBalance = selectedBalanceAccount
    ? calculateAccountBalance(selectedBalanceAccount, transactions)
    : netWorth
  const displayedCurrency = selectedBalanceAccount?.openingBalance.currency ?? 'TRY'
  const displayedLabel = selectedBalanceAccount
    ? selectedBalanceAccount.type === 'credit' ? 'KART BORCU' : 'HESAP BAKİYESİ'
    : 'NET VARLIK · TÜM PARA BİRİMLERİ · TRY'

  return <>
    <section className="balance-card">
      <div className="balance-top"><span>{displayedLabel}</span><label className="balance-account-picker"><span className="sr-only">Bakiye gösterilecek hesap</span><select value={selectedBalanceAccount?.id ?? ''} onChange={event => onBalanceAccountChange(event.target.value)} aria-label="Bakiye gösterilecek hesap"><option value="">Tüm hesaplar</option>{accounts.filter(account => account.archivedAt == null).map(account=><option key={account.id} value={account.id}>{account.name} · {account.openingBalance.currency}</option>)}</select><ChevronRight size={13}/></label></div>
      <div className="balance-value">{selectedBalanceAccount ? formatMoney(createMoney(displayedBalance, displayedCurrency)) : consolidatedNetWorth.complete ? formatMoney(createMoney(displayedBalance, 'TRY')) : '—'}</div>
      <div className="balance-foot"><span className="balance-dot" /> {selectedBalanceAccount ? selectedBalanceAccount.type === 'credit' ? 'Kredi kartı borç bakiyesi' : selectedBalanceAccount.institution || selectedBalanceAccount.name : !consolidatedNetWorth.complete ? 'Eksik veri: ' + [...consolidatedNetWorth.missingCurrencies.map(item => 'Kur ' + item), ...consolidatedNetWorth.missingAssets.map(item => 'Varlık fiyatı (' + item + ')')].join(', ') : consolidatedNetWorth.staleCurrencies.length || consolidatedNetWorth.staleAssets.length ? 'Eski veri: ' + [...consolidatedNetWorth.staleCurrencies.map(item => 'Kur ' + item), ...consolidatedNetWorth.staleAssets.map(item => 'Varlık fiyatı (' + item + ')')].join(', ') + ' · Değerlemeleri güncelle' : (accounts.filter(account=>account.archivedAt==null).length ? accounts.filter(account=>account.archivedAt==null).length + ' aktif hesap takip ediliyor' : 'Henüz hesap eklenmedi')}</div>
      <div className="balance-decoration decoration-one" /><div className="balance-decoration decoration-two" />
    </section>
    <div className="quick-expense-launch"><div><b>Harcama mı yaptın?</b><span>Unutmadan birkaç dokunuşla kaydet.</span></div><button type="button" className="primary-button" onClick={onQuickExpense}>+ Hızlı harcama</button></div><div className="section-heading"><div><h2>Özet</h2><p>Bu ayki finansal hareketlerin</p></div><span className="text-button">Bu ay</span></div>
    <div className="stat-grid">
      <article className="stat-card"><div className="stat-icon income"><ArrowDownLeft size={18} /></div><span>Gelir</span><strong>{formatMoney(createMoney(monthIncome, 'TRY'))}</strong><small>Bu ay</small></article>
      <article className="stat-card"><div className="stat-icon expense"><ArrowUpRight size={18} /></div><span>Gider</span><strong>{formatMoney(createMoney(monthExpense, 'TRY'))}</strong><small>Bu ay</small></article>
      <article className="stat-card"><div className="stat-icon transfer"><ArrowLeftRight size={18} /></div><span>Net nakit akışı</span><strong>{formatMoney(createMoney(monthIncome - monthExpense, 'TRY'))}</strong><small>Bu ay</small></article>
      <article className="stat-card"><div className="stat-icon transfer"><Percent size={18} /></div><span>Tasarruf oranı</span><strong>{monthSavingsRate === null ? '—' : '%' + monthSavingsRate.toFixed(1).replace('.', ',')}</strong><small>{monthIncome > 0 ? 'Net akış / gelir' : 'Gelir kaydı gerekli'}</small></article>
    </div>
    <section className="panel-card planning-card assistant-panel">
      <div className="panel-title"><div><h2>COMPOUND ne fark etti?</h2><p>Kayıtlı verilerinden çıkan açıklanabilir uyarılar ve öneriler.</p></div><span className="tool-count">{financialInsights.length} içgörü</span></div>
      {financialInsights.length ? <div className="assistant-insight-list">{financialInsights.map(insight=><article className={'assistant-insight '+insight.severity} key={insight.id}>
        <div className="assistant-insight-heading"><b>{insight.title}</b><span>{insight.severity==='critical'?'Öncelikli':insight.severity==='warning'?'Dikkat':insight.severity==='positive'?'Olumlu':'Bilgi'}</span></div>
        <p>{insight.summary}</p>
        {insight.amountMinorUnits!==undefined&&insight.currency&&<strong className="assistant-insight-amount">{formatMoney(createMoney(insight.amountMinorUnits,insight.currency))}</strong>}
        <details><summary>Neden bunu söylüyor?</summary><p>{insight.reason}</p><p><b>Ne yapabilirsin?</b> {insight.action}</p></details>
      </article>)}</div> : <p className="budget-note">Şu an dikkat gerektiren bir durum görünmüyor. Yeni işlemler ve planlar eklendikçe burada açıklamalı içgörüler oluşacak.</p>}
      <p className="budget-note">Bu öneriler yalnızca uygulamaya kaydedilmiş verilere dayanır. Eksik işlem veya güncel olmayan bilgi varsa sonuçlar da eksik olabilir.</p>
    </section>
    {showInAppReminders&&inAppReminders.length>0&&<section className="in-app-reminder"><b>Yaklaşan hatırlatmalar</b>{inAppReminders.slice(0,3).map(item=><div key={item.id}><span>{item.date}</span><strong>{item.body}</strong></div>)}</section>}
    <div className="spendable-strip"><div><span>TOPLAM SERBEST BAKİYE · TRY</span><strong>{formatMoney(createMoney(tryPosition?.spendableMinorUnits ?? 0, 'TRY'))}</strong><small>{formatMoney(createMoney(tryPosition?.reservedMinorUnits ?? 0, 'TRY'))} bekleyen ödemeler için ayrıldı · Kart borcu {formatMoney(createMoney(totalCardDebt, 'TRY'))}</small></div><span className="spendable-icon"><CreditCard size={20} /></span></div>
    <section className="panel-card planning-card">
      <div className="panel-title"><div><h2>Bugün harcayabileceğin</h2><p>Bekleyen rezervler çıktıktan sonra, ay sonuna veya bilinen bir sonraki gelire kadar.</p></div><strong>{dailySpendable ? formatMoney(createMoney(dailySpendable.minorUnits,'TRY'))+'/gün' : '—'}</strong></div>
      {dailySpendable ? <p className="budget-note">{dailySpendable.daysRemaining} gün · dönem sonu {dailySpendable.periodEnd}{nextIncome ? ' · Sonraki beklenen gelir: ' + nextIncome.date + ' · ' + formatMoney(createMoney(nextIncome.amountMinorUnits, 'TRY')) : ''} · Beklenen gelir henüz bakiyene eklenmedi; bu tutar yalnızca mevcut serbest bakiyenin zamana bölünmüş üst sınır tahminidir.</p> : <p className="budget-note">TRY cinsinden aktif nakit/banka bakiyesi bulunamadı.</p>}
    </section>
    <section className="panel-card planning-card">
      <div className="panel-title"><div><h2>90 günlük nakit akışı</h2><p>Mevcut bakiyeler, beklenen tek seferlik/düzenli gelir ve giderler, bekleyen ödemeler ve kart ekstre vadeleri.</p></div><span className="tool-count">{cashflowForecast.reduce((sum,item)=>sum+item.events.length,0)} planlı hareket</span></div>
      {cashflowForecast.length ? cashflowForecast.map(forecast=><article className="forecast-currency" key={forecast.currency}>
        <div className="forecast-currency-head"><b>{forecast.currency}</b><span>Başlangıç {formatMoney(createMoney(forecast.startingBalanceMinorUnits,forecast.currency))}</span><strong className={forecast.lowestBalanceMinorUnits<0?'negative-text':'positive-text'}>En düşük {formatMoney(createMoney(forecast.lowestBalanceMinorUnits,forecast.currency))}</strong></div>
        <div className="forecast-low-date">En düşük bakiye günü: {forecast.lowestBalanceDate}</div>
        <div className="forecast-event-list">{forecast.events.slice(0,4).map((event,index)=><div key={event.date+event.title+event.source+index}><span>{event.date}</span><b>{event.title}{event.source==='one-time'?' · Tek seferlik':event.source==='recurring'?' · Düzenli':''}</b><strong className={event.direction==='in'?'amount-positive':'amount-negative'}>{event.direction==='in'?'+':'−'}{formatMoney(createMoney(event.amountMinorUnits,event.currency))}</strong></div>)}</div>
        {forecast.events.length>4&&<small className="budget-note">+{forecast.events.length-4} planlı hareket daha</small>}
      </article>) : <p className="budget-note">Projeksiyon oluşturmak için aktif hesap ekle.</p>}
      <p className="budget-note">Bu bir senaryodur; plansız harcamaları, değişken gelirleri ve henüz girilmemiş ekstreleri öngöremez. Para birimleri birbirine çevrilmez.</p>
    </section>
    <div className="lower-grid">
      <section className="panel-card activity-card">
        <div className="panel-title"><div><h2>Son işlemler</h2><p>Kaydettiğin son finansal hareketler</p></div><button className="subtle-button" onClick={onOpenTransactions}>Tümünü gör <ChevronRight size={14} /></button></div>
        {recentTransactions.length ? <div className="mini-transactions">{recentTransactions.map(item => <TransactionRow key={item.id} item={item} accounts={accounts} categories={categories} onDelete={onDeleteTransaction} onEdit={onEditTransaction} />)}</div> : <EmptyState icon={<ArrowLeftRight size={21} />} title="Henüz bir hareket yok" detail="İlk gelir veya giderini ekleyerek başlayabilirsin." />}
      </section>
      <section className="panel-card goal-card"><div className="panel-title"><div><h2>Sermaye hedefleri</h2><p>Acil durum rezervin ve yatırım havuzun</p></div><button className="subtle-button" onClick={onOpenGoals}>Tümünü gör <ChevronRight size={14} /></button></div>{capitalGoals.length ? <div className="goal-overview-list">{capitalGoals.slice(0,2).map(goal => { const account = accounts.find(item => item.id === goal.accountId); const progress = account ? calculateCapitalGoalProgress(goal, account, calculateAccountBalance(account, transactions)) : {currentMinorUnits:0,remainingMinorUnits:goal.target.minorUnits,progressPercent:0}; return <div className="goal-overview-item" key={goal.id}><div><b>{goal.name}</b><span>{formatMoney(createMoney(progress.currentMinorUnits,goal.target.currency))} / {formatMoney(goal.target)}</span></div><div className="budget-track"><span style={{width:progress.progressPercent+'%'}} /></div></div>})}</div> : <div className="goal-empty"><Target size={23}/><span>Henüz sermaye hedefi yok.</span><button className="subtle-button" onClick={onOpenGoals}>Hedef oluştur <ChevronRight size={14}/></button></div>}</section>
    </div>
    <section className="panel-card net-worth-history">
      <div className="panel-title"><div><h2>Net varlık geçmişi</h2><p>Son 6 ay · TRY · Ay sonu / güncel bakiye</p></div><strong>{netWorthHistory[netWorthHistory.length - 1]?.complete ? formatMoney(createMoney(netWorthHistory[netWorthHistory.length - 1].netWorthMinorUnits, 'TRY')) : 'Eksik kur'}</strong></div>
      <div className="net-worth-chart">{netWorthHistory.map(point => {
        const maximum = Math.max(1, ...netWorthHistory.filter(item => item.complete).map(item => Math.abs(item.netWorthMinorUnits)))
        const height = Math.max(3, Math.abs(point.netWorthMinorUnits) / maximum * 100)
        return <div className="net-worth-column" key={point.month}>
          <div className="net-worth-bar-wrap"><span className={point.netWorthMinorUnits < 0 ? 'net-worth-bar negative' : 'net-worth-bar'} style={{height: height + '%', opacity: point.complete ? 1 : 0.35}} /></div>
          <b>{point.complete ? formatMoney(createMoney(point.netWorthMinorUnits, 'TRY')) : '—'}</b>
          <small>{new Intl.DateTimeFormat('tr-TR', {month:'short'}).format(new Date(point.month + '-01T12:00:00'))}</small>
          {!point.complete && <small>Eksik veri: {[...point.missingCurrencies.map(item => 'Kur ' + item), ...point.missingAssets.map(item => 'Varlık ' + item)].join(', ')}</small>}
        </div>
      })}</div>
      <div className="budget-note">Geçmiş aylar ay sonuna kadar geçerli kur ve varlık değerlemeleriyle hesaplanır; içinde bulunduğumuz ay bugüne kadar kaydedilmiş hareketlerle hesaplanır. Eksik kur veya varlık fiyatı olan aylarda toplam gösterilmez.</div>
    </section>
  </>
}

function EmptyState({ icon, title, detail }: { icon: ReactNode; title: string; detail: string }) {
  return <div className="empty-state"><div className="empty-icon">{icon}</div><b>{title}</b><span>{detail}</span></div>
}
