import type { Dispatch, SetStateAction } from 'react'
import { createMoney, formatMoney, parseMoneyInput } from '../../domain/money'
import { simulateCompoundGrowth } from '../../domain/compound-growth'

interface GrowthSimulatorPanelProps {
  initial: string
  setInitial: Dispatch<SetStateAction<string>>
  monthly: string
  setMonthly: Dispatch<SetStateAction<string>>
  annualRate: string
  setAnnualRate: Dispatch<SetStateAction<string>>
  years: string
  setYears: Dispatch<SetStateAction<string>>
  annualInflation: string
  setAnnualInflation: Dispatch<SetStateAction<string>>
}

export function GrowthSimulatorPanel({
  initial, setInitial, monthly, setMonthly,
  annualRate, setAnnualRate, years, setYears, annualInflation, setAnnualInflation
}: GrowthSimulatorPanelProps) {
  let simulation: ReturnType<typeof simulateCompoundGrowth> = []
  let simulationError = ''

  try {
    const initialMinorUnits = parseMoneyInput(initial || '0', 'TRY').minorUnits
    const monthlyMinorUnits = parseMoneyInput(monthly || '0', 'TRY').minorUnits
    simulation = simulateCompoundGrowth({
      initialCapitalMinorUnits: initialMinorUnits,
      monthlyContributionMinorUnits: monthlyMinorUnits,
      annualReturnPercent: Number(annualRate),
      annualInflationPercent: Number(annualInflation),
      years: Number(years)
    })
  } catch (cause) {
    simulationError = cause instanceof Error ? cause.message : 'Simülasyon hesaplanamadı.'
  }

  const finalPoint = simulation[simulation.length - 1]
  const annualPoints = simulation.filter(point => point.month > 0 && point.month % 12 === 0)
  const maxBalance = Math.max(1, ...annualPoints.map(point => point.balanceMinorUnits))

  return <>
    <div className="section-heading section-heading-top"><div><h2>Sermayenin büyüme senaryosu</h2><p>Başlangıç paranı ve düzenli katkını zamana yayarak simüle et.</p></div></div>
    <div className="budget-note">TRY bazında varsayımsal hesap. Getiri ve enflasyon ayrı yıllık efektif varsayımlardır. Gelecekteki bakiye, birikimli enflasyon endeksine bölünerek bugünün TL alım gücüne çevrilir; aylık katkılar dönem sonunda eklenir.</div>
    <form className="entry-form growth-form" onSubmit={event => event.preventDefault()}>
      <div className="form-row">
        <label>Başlangıç sermayesi (TRY)<input inputMode="decimal" value={initial} onChange={event => setInitial(event.target.value)} /></label>
        <label>Aylık katkı (TRY)<input inputMode="decimal" value={monthly} onChange={event => setMonthly(event.target.value)} /></label>
      </div>
      <div className="form-row">
        <label>Varsayımsal yıllık getiri (%)<input type="number" min="0" max="100" step="0.1" value={annualRate} onChange={event => setAnnualRate(event.target.value)} /></label>
        <label>Süre (yıl)<input type="number" min="1" max="60" step="1" value={years} onChange={event => setYears(event.target.value)} /></label>
        <label>Yıllık enflasyon varsayımı (%)<input type="number" min="0" max="100" step="0.1" value={annualInflation} onChange={event => setAnnualInflation(event.target.value)} /></label>
      </div>
      {simulationError && <p className="form-hint">{simulationError}</p>}
    </form>
    {finalPoint && <>
      <div className="allocation-results growth-results">
        <article className="allocation-result"><span>Nominal dönem sonu</span><b>{formatMoney(createMoney(finalPoint.balanceMinorUnits, 'TRY'))}</b><small>Gelecekteki TL tutarı · {years} yıl</small></article>
        <article className="allocation-result"><span>Bugünün parasıyla reel değer</span><b>{formatMoney(createMoney(finalPoint.realBalanceMinorUnits, 'TRY'))}</b><small>%{annualInflation} enflasyon varsayımıyla alım gücü</small></article>
        <article className="allocation-result"><span>Toplam yatırılan</span><b>{formatMoney(createMoney(finalPoint.contributedMinorUnits, 'TRY'))}</b><small>Başlangıç + aylık katkılar</small></article>
        <article className="allocation-result"><span>Nominal varsayımsal getiri</span><b className="amount-positive">{formatMoney(createMoney(finalPoint.gainMinorUnits, 'TRY'))}</b><small>Toplam nominal katkı üzerindeki fark</small></article>
        <article className="allocation-result"><span>Reel katkı sonrası fark</span><b className={finalPoint.realGainMinorUnits >= 0 ? 'amount-positive' : 'amount-negative'}>{formatMoney(createMoney(finalPoint.realGainMinorUnits, 'TRY'))}</b><small>Katkıların da bugünkü alım gücüne çevrilmiş hali</small></article>
        <article className="allocation-result"><span>Toplam nominal katkı</span><b>{formatMoney(createMoney(finalPoint.contributedMinorUnits, 'TRY'))}</b><small>Başlangıç + aylık katkılar</small></article>
        <article className="allocation-result"><span>Katkıların bugünkü değeri</span><b>{formatMoney(createMoney(finalPoint.realContributedMinorUnits, 'TRY'))}</b><small>Enflasyona göre indirgenmiş katkılar</small></article>
      </div>
      <section className="panel-card growth-chart-card">
        <div className="panel-title"><div><h2>Yıllık büyüme</h2><p>Her sütun ilgili yılın sonundaki tahmini bakiyeyi gösterir.</p></div></div>
        <div className="growth-chart">{annualPoints.map(point => <div className="growth-column" key={point.month}><div className="growth-bar-wrap"><span className="growth-bar" style={{height: Math.max(2, point.balanceMinorUnits / maxBalance * 100) + '%'}} /></div><b>{formatMoney(createMoney(point.balanceMinorUnits, 'TRY'))}</b><small>{point.month / 12}. yıl</small></div>)}</div>
      </section>
    </>}
    <div className="budget-note growth-disclaimer">Bu bir tahmindir, getiri garantisi değildir. Gerçek yatırım getirileri değişken olabilir. Vergiler, komisyonlar, yatırım ürünlerinin değişken getirileri ve enflasyon varsayımının zaman içindeki değişimi hesaba katılmaz. Bu simülasyon gerçek hesaplarına veya sermaye hedeflerine veri yazmaz.</div>
  </>
}
