import { describe, expect, it } from 'vitest'
import { simulateCompoundGrowth } from './compound-growth'

describe('simulateCompoundGrowth', () => {
  it('keeps the initial capital unchanged at a zero return rate', () => {
    const points = simulateCompoundGrowth({ initialCapitalMinorUnits: 100_000, monthlyContributionMinorUnits: 0, annualReturnPercent:  0, years: 1 })
    expect(points).toHaveLength(13)
    expect(points[0]).toMatchObject({ month: 0, balanceMinorUnits: 100_000, gainMinorUnits: 0 })
    expect(points.at(-1)?.balanceMinorUnits).toBe(100_000)
  })

  it('adds end-of-month contributions without inventing returns at zero rate', () => {
    const points = simulateCompoundGrowth({ initialCapitalMinorUnits: 50_000, monthlyContributionMinorUnits: 10_000, annualReturnPercent: 0, years: 2 })
    expect(points.at(-1)).toMatchObject({ balanceMinorUnits: 290_000, contributedMinorUnits: 290_000, gainMinorUnits: 0 })
  })

  it('compounds the initial capital and monthly contributions', () => {
    const points = simulateCompoundGrowth({ initialCapitalMinorUnits: 100_000, monthlyContributionMinorUnits: 10_000, annualReturnPercent: 12, years: 1 })
    expect(points.at(-1)!.balanceMinorUnits).toBeGreaterThan(220_000)
    expect(points.at(-1)!.gainMinorUnits).toBeGreaterThan(0)
  })

  it('keeps real and nominal values equal when inflation is zero', () => {
    const points = simulateCompoundGrowth({ initialCapitalMinorUnits: 100_000, monthlyContributionMinorUnits: 5_000, annualReturnPercent: 10, annualInflationPercent: 0, years: 5 })
    expect(points.at(-1)?.realBalanceMinorUnits).toBe(points.at(-1)?.balanceMinorUnits)
    expect(points.at(-1)?.realContributedMinorUnits).toBe(points.at(-1)?.contributedMinorUnits)
  })

  it('reduces purchasing power when inflation is positive and return is zero', () => {
    const points = simulateCompoundGrowth({ initialCapitalMinorUnits: 100_000, monthlyContributionMinorUnits: 0, annualReturnPercent: 0, annualInflationPercent: 20, years: 5 })
    expect(points.at(-1)?.balanceMinorUnits).toBe(100_000)
    expect(points.at(-1)!.realBalanceMinorUnits).toBeLessThan(100_000)
  })

  it('shows nearly unchanged purchasing power when nominal return equals inflation', () => {
    const points = simulateCompoundGrowth({ initialCapitalMinorUnits: 100_000, monthlyContributionMinorUnits: 0, annualReturnPercent: 20, annualInflationPercent: 20, years: 5 })
    expect(Math.abs(points.at(-1)!.realBalanceMinorUnits - 100_000)).toBeLessThan(2)
  })

  it('applies a different inflation assumption to each projection year', () => {
    const points = simulateCompoundGrowth({
      initialCapitalMinorUnits: 100_000,
      monthlyContributionMinorUnits: 0,
      annualReturnPercent: 0,
      annualInflationRates: [20, 10],
      years: 2
    })
    expect(points[12].realBalanceMinorUnits).toBe(83_333)
    expect(points[24].realBalanceMinorUnits).toBe(75_758)
  })

  it('carries the last inflation assumption forward for longer projections', () => {
    const points = simulateCompoundGrowth({
      initialCapitalMinorUnits: 100_000,
      monthlyContributionMinorUnits: 0,
      annualReturnPercent: 0,
      annualInflationRates: [20, 10],
      years: 3
    })
    expect(points[36].realBalanceMinorUnits).toBeLessThan(points[24].realBalanceMinorUnits)
  })

  it('rejects invalid inflation assumptions and paths', () => {
    expect(() => simulateCompoundGrowth({ initialCapitalMinorUnits: 0, monthlyContributionMinorUnits: 0, annualReturnPercent: 5, annualInflationPercent: -1, years: 1 })).toThrow()
    expect(() => simulateCompoundGrowth({ initialCapitalMinorUnits: 0, monthlyContributionMinorUnits: 0, annualReturnPercent: 5, annualInflationPercent: 101, years: 1 })).toThrow()
    expect(() => simulateCompoundGrowth({ initialCapitalMinorUnits: 0, monthlyContributionMinorUnits: 0, annualReturnPercent: 5, annualInflationRates: [], years: 1 })).toThrow()
    expect(() => simulateCompoundGrowth({ initialCapitalMinorUnits: 0, monthlyContributionMinorUnits: 0, annualReturnPercent: 5, annualInflationRates: [20, 101], years: 1 })).toThrow()
  })

  it('rejects invalid money, rate, duration and unsafe results', () => {
    const base = { initialCapitalMinorUnits: 0, monthlyContributionMinorUnits: 0, annualReturnPercent: 5, years: 1 }
    expect(() => simulateCompoundGrowth({ ...base, initialCapitalMinorUnits: -1 })).toThrow()
    expect(() => simulateCompoundGrowth({ ...base, monthlyContributionMinorUnits: 1.5 })).toThrow()
    expect(() => simulateCompoundGrowth({ ...base, annualReturnPercent: 101 })).toThrow()
    expect(() => simulateCompoundGrowth({ ...base, years: 0 })).toThrow()
    expect(() => simulateCompoundGrowth({ ...base, initialCapitalMinorUnits: Number.MAX_SAFE_INTEGER, annualReturnPercent: 100, years: 100 })).toThrow()
  })
})
