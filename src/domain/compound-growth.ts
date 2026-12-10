export interface CompoundGrowthInput {
  initialCapitalMinorUnits: number
  monthlyContributionMinorUnits: number
  annualReturnPercent: number
  years: number
}

export interface CompoundGrowthPoint {
  month: number
  balanceMinorUnits: number
  contributedMinorUnits: number
  gainMinorUnits: number
}

/**
 * Illustrative monthly compounding model.
 * The annual rate is an effective annual rate converted to an equivalent
 * monthly rate. Contributions are added at the end of each month.
 */
export function simulateCompoundGrowth(input: CompoundGrowthInput): CompoundGrowthPoint[] {
  const { initialCapitalMinorUnits, monthlyContributionMinorUnits, annualReturnPercent, years } = input
  if (!Number.isSafeInteger(initialCapitalMinorUnits) || initialCapitalMinorUnits < 0) {
    throw new RangeError('Başlangıç sermayesi negatif olmayan güvenli bir tam sayı olmalı.')
  }
  if (!Number.isSafeInteger(monthlyContributionMinorUnits) || monthlyContributionMinorUnits < 0) {
    throw new RangeError('Aylık katkı negatif olmayan güvenli bir tam sayı olmalı.')
  }
  if (!Number.isFinite(annualReturnPercent) || annualReturnPercent < 0 || annualReturnPercent > 100) {
    throw new RangeError('Yıllık varsayımsal getiri %0 ile %100 arasında olmalı.')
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
    gainMinorUnits: 0
  }]

  for (let month = 1; month <= months; month += 1) {
    balance = balance * (1 + monthlyRate) + monthlyContributionMinorUnits
    const contributed = initialCapitalMinorUnits + monthlyContributionMinorUnits * month
    const roundedBalance = Math.round(balance)
    if (!Number.isSafeInteger(roundedBalance) || !Number.isSafeInteger(contributed)) {
      throw new RangeError('Simülasyon sonucu güvenli hesaplama sınırını aşıyor.')
    }
    points.push({
      month,
      balanceMinorUnits: roundedBalance,
      contributedMinorUnits: contributed,
      gainMinorUnits: roundedBalance - contributed
    })
  }

  return points
}
