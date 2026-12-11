import type { CategoryBudget } from './budget'
import { calculateBudgetSpent } from './budget'
import type { FinancialCategory } from './category'
import type { FinancialTransaction } from './transaction'
import type { CurrencyPosition } from './obligation'
import type { CashflowForecast } from './financial-planning'
import { localMonthKey } from './date'
import { formatMoney } from './money'

export type FinancialInsightSeverity = 'critical' | 'warning' | 'positive' | 'info'

export interface FinancialInsight {
  id: string
  severity: FinancialInsightSeverity
  title: string
  summary: string
  reason: string
  action: string
  amountMinorUnits?: number
  currency?: string
}

export interface FinancialInsightInput {
  spendablePositions: CurrencyPosition[]
  cashflowForecast: CashflowForecast[]
  budgets: CategoryBudget[]
  categories: FinancialCategory[]
  transactions: FinancialTransaction[]
  monthIncome: number
  monthExpense: number
  savingsRate: number | null
  missingCurrencies?: string[]
  staleCurrencies?: string[]
  missingAssets?: string[]
  staleAssets?: string[]
  referenceDate?: Date
}

/**
 * Produces explainable, deterministic insights from recorded data.
 * It never invents income, converts currencies, or treats forecasts as confirmed payments.
 */
export function buildFinancialInsights(input: FinancialInsightInput): FinancialInsight[] {
  const referenceDate = input.referenceDate ?? new Date()
  if (!Number.isFinite(referenceDate.getTime())) throw new TypeError('Reference date is invalid.')
  const month = localMonthKey(referenceDate)
  const insights: Array<FinancialInsight & { priority: number }> = []

  const tryPosition = input.spendablePositions.find(position => position.currency === 'TRY')
  if (tryPosition && tryPosition.spendableMinorUnits < 0) {
    insights.push({
      id: 'negative-spendable-try',
      severity: 'critical',
      priority: 100,
      title: 'Serbest bakiyen eksiye düşmüş',
      summary: 'Bekleyen ödemeler ve ayrılmış düzenli giderler, mevcut TRY bakiyeni aşıyor.',
      reason: 'Hesap bakiyelerinden bekleyen ödemeler ve önümüzdeki 30 günlük düzenli gider rezervleri çıkarıldı.',
      action: 'Ödeme tarihlerini ve tutarlarını kontrol et. Zorunlu olmayan harcamaları ertele veya ödeme planını güncelle.',
      amountMinorUnits: Math.abs(tryPosition.spendableMinorUnits),
      currency: 'TRY'
    })
  }

  for (const forecast of input.cashflowForecast) {
    if (forecast.lowestBalanceMinorUnits >= 0) continue
    insights.push({
      id: 'forecast-negative-' + forecast.currency,
      severity: 'warning',
      priority: 90,
      title: forecast.currency + ' bakiyesinde açık riski',
      summary: 'Mevcut planlı hareketler gerçekleşirse ' + forecast.lowestBalanceDate + ' tarihinde bakiye eksiye inebilir.',
      reason: '90 günlük senaryoda kayıtlı başlangıç bakiyesi ile bekleyen ödemeler, kart vadeleri ve tekrarlayan işlemler birlikte hesaplandı.',
      action: 'Bu tarihten önce gelir ekleyip ekleyemeyeceğini veya ödemelerin tarihini değiştirip değiştiremeyeceğini kontrol et. Bu bir tahmindir; kesin sonuç değildir.',
      amountMinorUnits: Math.abs(forecast.lowestBalanceMinorUnits),
      currency: forecast.currency
    })
  }

  const activeBudgets = input.budgets.filter(budget =>
    budget.deleted_at === null &&
    budget.startsOn.slice(0, 7) === month
  )
  for (const budget of activeBudgets) {
    const category = input.categories.find(item => item.id === budget.categoryId)
    if (!category || category.archivedAt !== null) continue
    const monthTransactions = input.transactions.filter(transaction =>
      transaction.deleted_at === null &&
      transaction.occurredAt.slice(0, 7) === month &&
      transaction.amount.currency === budget.amount.currency
    )
    const spent = calculateBudgetSpent(budget, input.categories, monthTransactions)
    const usage = spent / budget.amount.minorUnits
    if (usage < 0.8) continue
    const remaining = budget.amount.minorUnits - spent
    insights.push({
      id: 'budget-' + budget.id,
      severity: usage >= 1 ? 'critical' : 'warning',
      priority: usage >= 1 ? 85 : 65,
      title: category.name + (usage >= 1 ? ' bütçesi aşıldı' : ' bütçesinin %' + Math.round(usage * 100) + '’i kullanıldı'),
      summary: usage >= 1
        ? 'Bu ay ' + category.name + ' harcamaların belirlediğin limiti geçti.'
        : 'Ay bitmeden bu kategoride kalan bütçe azalıyor.',
      reason: 'Bu ay bu kategoriye ' + formatMoney({ minorUnits: spent, currency: budget.amount.currency }) + ' kaydedilmiş. Aylık limitin ' + formatMoney(budget.amount) + '.',
      action: usage >= 1
        ? 'Son işlemleri ve kategori atamalarını gözden geçir. Limitin gerçekçi değilse gelecek ay için güncelle.'
        : 'Ayın kalanında bu kategorideki yeni harcamaları yavaşlat veya başka bir kategoriden bilinçli şekilde pay ayır.',
      amountMinorUnits: Math.abs(remaining),
      currency: budget.amount.currency
    })
  }

  if (input.monthIncome > 0 && input.monthExpense > input.monthIncome) {
    insights.push({
      id: 'monthly-expenses-exceed-income',
      severity: 'warning',
      priority: 80,
      title: 'Bu ay giderlerin gelirini geçti',
      summary: 'Kayıtlı giderlerin, bu ay kaydettiğin gelirden daha yüksek.',
      reason: 'Yalnızca bu ay kaydedilmiş TRY gelir ve giderleri karşılaştırıldı; transferler gelir veya gider sayılmadı.',
      action: 'En yüksek gider kategorilerini incele ve tek seferlik harcamalarla düzenli giderleri birbirinden ayır.',
      amountMinorUnits: input.monthExpense - input.monthIncome,
      currency: 'TRY'
    })
  } else if (input.savingsRate !== null && input.monthIncome > 0 && input.savingsRate >= 0 && input.savingsRate < 10) {
    insights.push({
      id: 'low-savings-rate',
      severity: 'info',
      priority: 35,
      title: 'Tasarruf payın düşük',
      summary: 'Bu ay gelirinin yaklaşık %' + input.savingsRate.toFixed(1).replace('.', ',') + '’i giderlerden sonra kaldı.',
      reason: 'Tasarruf oranı, kaydedilmiş gelirden kaydedilmiş giderler çıkarılarak hesaplanır. Henüz girilmemiş işlemler bu orana dahil değildir.',
      action: 'Önce tekrar eden ve zorunlu olmayan giderleri incele; sürdürülebilir küçük bir tasarruf hedefi belirle.'
    })
  } else if (input.savingsRate !== null && input.monthIncome > 0 && input.savingsRate >= 20) {
    insights.push({
      id: 'healthy-savings-rate',
      severity: 'positive',
      priority: 20,
      title: 'Bu ay gelirinin anlamlı bir kısmı kaldı',
      summary: 'Kayıtlı gelirinin yaklaşık %' + input.savingsRate.toFixed(1).replace('.', ',') + '’i giderlerden sonra kaldı.',
      reason: 'Bu oran yalnızca kaydedilmiş TRY gelir ve giderlerine dayanır; yatırım getirisi veya enflasyon etkisini göstermez.',
      action: 'Bu tutarın ne kadarını acil durum rezervine, ne kadarını hedeflerine ayırabileceğini değerlendirebilirsin.'
    })
  }

  const missing = [...new Set(input.missingCurrencies ?? [])]
  if (missing.length) {
    insights.push({
      id: 'missing-exchange-rates',
      severity: 'warning',
      priority: 75,
      title: 'Net varlık hesabında eksik kur var',
      summary: missing.join(', ') + ' bakiyeleri TRY toplamına çevrilemedi.',
      reason: 'Güvenilir bir kur bulunmadığında uygulama sıfır değer varsaymak yerine toplam net varlığı eksik olarak işaretler.',
      action: 'Döviz & Kurlar bölümünden eksik para birimleri için güncel veya ilgili tarihli kur ekle.'
    })
  } else {
    const stale = [...new Set(input.staleCurrencies ?? [])]
    if (stale.length) {
      insights.push({
        id: 'stale-exchange-rates',
        severity: 'info',
        priority: 30,
        title: 'Bazı döviz kurları eski',
        summary: stale.join(', ') + ' için kullanılan kur güncel olmayabilir.',
        reason: 'Net varlık toplamı son kayıtlı kurla hesaplanıyor; kur tarihi değiştikçe TRY karşılığı da değişebilir.',
        action: 'Döviz & Kurlar bölümünden referans kurlarını yenile.'
      })
    }
  }

  const missingAssets = [...new Set(input.missingAssets ?? [])]
  if (missingAssets.length) {
    insights.push({
      id: 'missing-asset-valuations',
      severity: 'warning',
      priority: 74,
      title: 'Bazı varlıkların fiyatı girilmemiş',
      summary: missingAssets.join(', ') + ' için miktar ve geçerli birim fiyat kaydı bulunamadı.',
      reason: 'Fiyatı bilinmeyen varlıklar net varlığa sıfır değerle eklenmez; toplam eksik olarak işaretlenir.',
      action: 'Altın & Varlıklar bölümünden ilgili enstrümanın miktarını ve tarihli birim fiyatını kaydet.'
    })
  }
  const staleAssets = [...new Set(input.staleAssets ?? [])]
  if (staleAssets.length) {
    insights.push({
      id: 'stale-asset-valuations',
      severity: 'info',
      priority: 29,
      title: 'Bazı varlık değerlemeleri eski',
      summary: staleAssets.join(', ') + ' için son fiyat kaydı beş günden eski.',
      reason: 'Net varlık son kaydedilen miktar ve birim fiyatla hesaplanıyor; piyasa değeri değişmiş olabilir.',
      action: 'Altın & Varlıklar bölümünden miktar ve fiyat snapshotını güncelle.'
    })
  }

  return insights
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))
    .slice(0, 5)
    .map(({ priority: _priority, ...insight }) => insight)
}
