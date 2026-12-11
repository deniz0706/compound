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
  inflationMode: 'tcmb' | 'manual'
  setInflationMode: Dispatch<SetStateAction<'tcmb' | 'manual'>>
}

const TCMB_INFLATION_PATH = [21, 13.5, 9, 5]
const TCMB_SOURCE_DATE = '12 Kasım 2026'
const TCMB_SOURCE_URL = 'https://www.tcmb.gov.tr/wps/wcm/connect/TR/TCMB+TR/Main+Menu/Yayinlar/Raporlar/Enflasyon+Raporu/2026/Enflasyon+Raporu+2026+-+IV/'

export function GrowthSimulatorPanel({
  initial, setInitial, monthly, setMonthly,
  annualRate, setAnnualRate, years, setYears, annualInflation, setAnnualInflation,
  inflationMode, setInflationMode
}: GrowthSimulatorPanelProps) {
  let simulation: ReturnType<typeof simulateCompoundGrowth> = []
  let simulationError = ''
  const duration = Number(years)
  const inflationPath = Array.from(
    { length: Number.isInteger(duration) && duration > 0 && duration <= 100 ? duration : 0 },
    (_, index) => TCMB_INFLATION_PATH[Math.min(index, TCMB_INFLATION_PATH.length - 1)]
  )
  const selectedInflationPath = inflationMode === 'tcmb' ? inflationPath : undefined
  const effectiveInflationLabel = inflationMode === 'tcmb'
    ? 'TCMB tahmin patikası'
    : '%' + annualInflation + ' sabit yıllık varsayım'

  try {
    const initialMinorUnits = parseMoneyInput(initial || '0', 'TRY').minorUnits
    const monthlyMinorUnits = parseMoneyInput(monthly || '0', 'TRY').minorUnits
    simulation = simulateCompoundGrowth({
      initialCapitalMinorUnits: initialMinorUnits,
      monthlyContributionMinorUnits: monthlyMinorUnits,
      annualReturnPercent: Number(annualRate),
      annualInflationPercent: inflationMode === 'manual' ? Number(annualInflation) : 0,
      annualInflationRates: selectedInflationPath,
      years: duration
    })
  } catch (cause) {
    simulationError = cause instanceof Error ? cause.message : 'Simülasyon hesaplanamadı.'
  }

  const finalPoint = simulation[simulation.length - 1]
  const annualPoints = simulation.filter(point => point.month > 0 && point.month % 12 === 0)
  const maxBalance = Math.max(1, ...annualPoints.map(point => point.balanceMinorUnits))

  return <>
    <div className="section-heading section-heading-top"><div><h2>Sermayenin büyüme senaryosu</h2><p>Başlangıç paranı ve düzenli katkını zamana yayarak simüle et.</p></div></div>
    <div className="budget-note">TRY bazında varsayımsal hesap. Getiri ve enflasyon ayrı varsayımlardır. Gelecekteki bakiye, birikimli enflasyon endeksine bölünerek bugünün TL alım gücüne çevrilir; aylık katkılar dönem sonunda eklenir.</div>
    <form className="entry-form growth-form" onSubmit={event => event.preventDefault()}>
      <div className="form-row">
        <label>Başlangıç sermayesi (TRY)<input inputMode="decimal" value={initial} onChange={event => setInitial(event.target.value)} /></label>
        <label>Aylık katkı (TRY)<input inputMode="decimal" value={monthly} onChange={event => setMonthly(event.target.value)} /></label>
      </div>
      <div className="form-row">
        <label>Varsayımsal yıllık getiri (%)<input type="number" min="0" max="100" step="0.1" value={annualRate} onChange={event => setAnnualRate(event.target.value)} /></label>
        <label>Süre (yıl)<input type="number" min="1" max="60" step="1" value={years} onChange={event => setYears(event.target.value)} /></label>
      </div>
      <div className="form-row">
        <label>Enflasyon varsayımı
          <select value={inflationMode} onChange={event => setInflationMode(event.target.value as 'tcmb' | 'manual')}>
            <option value="tcmb">TCMB tahminleri (önerilen başlangıç)</option>
            <option value="manual">Kendim belirleyeceğim</option>
          </select>
        </label>
        {inflationMode === 'manual' && <label>Yıllık enflasyon (%)<input type="number" min="0" max="100" step="0.1" value={annualInflation} onChange={event => setAnnualInflation(event.target.value)} /></label>}
      </div>
      {inflationMode === 'tcmb' ? <div className="budget-note">
        <strong>Kaynak: TCMB Enflasyon Raporu 2026-IV · {TCMB_SOURCE_DATE}.</strong>
        <p>Simülasyonda sırasıyla 1. yıl %21, 2. yıl %13,5, 3. yıl %9; sonraki yıllarda %5 kullanılır. Bunlar TCMB'nin yayımladığı yıl sonu tahminleri ve orta vadeli hedefidir; kişisel enflasyonunu veya gerçekleşecek oranları garanti etmez.</p>
        <a href={TCMB_SOURCE_URL} target="_blank" rel="noreferrer">TCMB raporunu incele</a>
      </div> : <div className="budget-note">Girdiğin oran her yıl aynı kabul edilir. Bu, yalnızca kendi senaryon; resmî tahmin değildir.</div>}
      {simulationError && <p className="form-hint">{simulationError}</p>}
    </form>
    {finalPoint && <>
      <div className="allocation-results growth-results">
        <article className="allocation-result"><span>Nominal dönem sonu</span><b>{formatMoney(createMoney(finalPoint.balanceMinorUnits, 'TRY'))}</b><small>Gelecekteki TL tutarı · {years} yıl</small></article>
        <article className="allocation-result"><span>Bugünün parasıyla reel değer</span><b>{formatMoney(createMoney(finalPoint.realBalanceMinorUnits, 'TRY'))}</b><small>{effectiveInflationLabel} ile düzeltilmiş alım gücü</small></article>
        <article className="allocation-result"><span>Nominal varsayımsal getiri</span><b className="amount-positive">{formatMoney(createMoney(finalPoint.gainMinorUnits, 'TRY'))}</b><small>Toplam nominal katkı üzerindeki fark</small></article>
        <article className="allocation-result"><span>Reel katkı sonrası fark</span><b className={finalPoint.realGainMinorUnits >= 0 ? 'amount-positive' : 'amount-negative'}>{formatMoney(createMoney(finalPoint.realGainMinorUnits, 'TRY'))}</b><small>Katkıların da bugünkü alım gücüne çevrilmiş hali</small></article>
        <article className="allocation-result"><span>Toplam nominal katkı</span><b>{formatMoney(createMoney(finalPoint.contributedMinorUnits, 'TRY'))}</b><small>Başlangıç + aylık katkılar</small></article>
        <article className="allocation-result"><span>Katkıların bugünkü değeri</span><b>{formatMoney(createMoney(finalPoint.realContributedMinorUnits, 'TRY'))}</b><small>Enflasyona göre indirgenmiş katkılar</small></article>
      </div>
      <section className="panel-card growth-chart-card">
        <div className="panel-title"><div><h2>Yıllık büyüme</h2><p>Her sütun ilgili yılın sonundaki nominal bakiyeyi gösterir.</p></div></div>
        <div className="growth-chart">{annualPoints.map(point => <div className="growth-column" key={point.month}><div className="growth-bar-wrap"><span className="growth-bar" style={{height: Math.max(2, point.balanceMinorUnits / maxBalance * 100) + '%'}} /></div><b>{formatMoney(createMoney(point.balanceMinorUnits, 'TRY'))}</b><small>{point.month / 12}. yıl</small></div>)}</div>
      </section>
    </>}
    <div className="budget-note growth-disclaimer">Bu bir tahmindir, getiri garantisi değildir. TCMB tahminleri de zaman içinde değişebilir. Gerçek yatırım getirileri, vergiler, komisyonlar ve kişisel enflasyon farklılıkları sonucu değiştirir. Bu simülasyon gerçek hesaplarına veya sermaye hedeflerine veri yazmaz.</div>
  </>
}
