export interface CompoundGrowthInput {
  initialCapitalMinorUnits: number
  monthlyContributionMinorUnits: number
  annualReturnPercent: number
  years: number
  annualInflationPercent?: number
  annualInflationRates?: number[]
}

export interface CompoundGrowthPoint {
  month: number
  balanceMinorUnits: number
  contributedMinorUnits: number
  gainMinorUnits: number
  realBalanceMinorUnits: number
  realContributedMinorUnits: number
  realGainMinorUnits: number
}

/**
 * Illustrative monthly compounding model.
 * The annual return is an effective annual rate converted to an equivalent
 * monthly rate. Contributions are added at the end of each month.
 * When supplied, annualInflationRates contains one effective annual inflation
 * assumption per projection year; the last rate is carried forward.
 */
export function simulateCompoundGrowth(input: CompoundGrowthInput): CompoundGrowthPoint[] {
  const {
    initialCapitalMinorUnits,
    monthlyContributionMinorUnits,
    annualReturnPercent,
    years,
    annualInflationPercent = 0,
    annualInflationRates
  } = input
  if (!Number.isSafeInteger(initialCapitalMinorUnits) || initialCapitalMinorUnits < 0) {
    throw new RangeError('Başlangıç sermayesi negatif olmayan güvenli bir tam sayı olmalı.')
  }
  if (!Number.isSafeInteger(monthlyContributionMinorUnits) || monthlyContributionMinorUnits < 0) {
    throw new RangeError('Aylık katkı negatif olmayan güvenli bir tam sayı olmalı.')
  }
  if (!Number.isFinite(annualReturnPercent) || annualReturnPercent < 0 || annualReturnPercent > 100) {
    throw new RangeError('Yıllık varsayımsal getiri %0 ile %100 arasında olmalı.')
  }
  if (!Number.isFinite(annualInflationPercent) || annualInflationPercent < 0 || annualInflationPercent > 100) {
    throw new RangeError('Yıllık enflasyon varsayımı %0 ile %100 arasında olmalı.')
  }
  if (annualInflationRates && (
    annualInflationRates.length === 0 ||
    annualInflationRates.some(rate => !Number.isFinite(rate) || rate < 0 || rate > 100)
  )) {
    throw new RangeError('Yıllık enflasyon patikasındaki tüm oranlar %0 ile %100 arasında olmalı.')
  }
  if (!Number.isInteger(years) || years < 1 || years > 100) {
    throw new RangeError('Süre 1 ile 100 yıl arasında tam sayı olmalı.')
  }

  const months = years * 12
  const monthlyRate = (1 + annualReturnPercent / 100) ** (1 / 12) - 1
  let balance = initialCapitalMinorUnits
  const points: CompoundGrowthPoint[] = [{
    month: 0,
    balanceMinorUnits: initialCapitalMinorUnits,
    contributedMinorUnits: initialCapitalMinorUnits,
    gainMinorUnits: 0,
    realBalanceMinorUnits: initialCapitalMinorUnits,
    realContributedMinorUnits: initialCapitalMinorUnits,
    realGainMinorUnits: 0
  }]

  let realContributed = initialCapitalMinorUnits
  let inflationIndex = 1
  for (let month = 1; month <= months; month += 1) {
    balance = balance * (1 + monthlyRate) + monthlyContributionMinorUnits
    const contributed = initialCapitalMinorUnits + monthlyContributionMinorUnits * month
    const yearIndex = Math.floor((month - 1) / 12)
    const annualInflation = annualInflationRates
      ? annualInflationRates[Math.min(yearIndex, annualInflationRates.length - 1)]
      : annualInflationPercent
    const monthlyInflationRate = (1 + annualInflation / 100) ** (1 / 12) - 1
    inflationIndex *= 1 + monthlyInflationRate
    realContributed += monthlyContributionMinorUnits / inflationIndex
    const roundedBalance = Math.round(balance)
    const realBalance = Math.round(balance / inflationIndex)
    const roundedRealContributed = Math.round(realContributed)
    if (!Number.isSafeInteger(roundedBalance) || !Number.isSafeInteger(contributed) || !Number.isSafeInteger(realBalance) || !Number.isSafeInteger(roundedRealContributed)) {
      throw new RangeError('Simülasyon sonucu güvenli hesaplama sınırını aşıyor.')
    }
    points.push({
      month,
      balanceMinorUnits: roundedBalance,
      contributedMinorUnits: contributed,
      gainMinorUnits: roundedBalance - contributed,
      realBalanceMinorUnits: realBalance,
      realContributedMinorUnits: roundedRealContributed,
      realGainMinorUnits: realBalance - roundedRealContributed
    })
  }

  return points
}
