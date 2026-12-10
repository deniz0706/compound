import { describe, expect, it } from 'vitest'
import { simulateCompoundGrowth } from './compound-growth'

describe('simulateCompoundGrowth', () => {
  it('returns the initial capital when duration is zero months? no: duration starts at one year', () => {
    const points = simulateCompoundGrowth({ initialCapitalMinorUnits: 100_000, monthlyContributionMinorUnits: 0, annualReturnPercent: 0, years: 1 })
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

  it('rejects invalid money, rate, duration and unsafe results', () => {
    const base = { initialCapitalMinorUnits: 0, monthlyContributionMinorUnits: 0, annualReturnPercent: 5, years: 1 }
    expect(() => simulateCompoundGrowth({ ...base, initialCapitalMinorUnits: -1 })).toThrow()
    expect(() => simulateCompoundGrowth({ ...base, monthlyContributionMinorUnits: 1.5 })).toThrow()
    expect(() => simulateCompoundGrowth({ ...base, annualReturnPercent: 101 })).toThrow()
    expect(() => simulateCompoundGrowth({ ...base, years: 0 })).toThrow()
    expect(() => simulateCompoundGrowth({ ...base, initialCapitalMinorUnits: Number.MAX_SAFE_INTEGER, annualReturnPercent: 100, years: 100 })).toThrow()
  })
})
