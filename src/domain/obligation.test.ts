import { describe, expect, it } from 'vitest'
import { calculateSpendableByCurrency, validateObligation, type FinancialObligation } from './obligation'

const base: FinancialObligation = {
  id: 'obligation-1',
  created_at: '2026-12-09T10:00:00.000Z',
  updated_at: '2026-12-09T10:00:00.000Z',
  deleted_at: null,
  owner_id: null,
  title: 'Kira',
  amount: { minorUnits: 1250000, currency: 'TRY' },
  dueOn: '2026-12-15',
  accountId: null,
  status: 'pending',
  note: null
}

describe('financial obligations', () => {
  it('validates a positive amount and real calendar date', () => {
    expect(() => validateObligation(base)).not.toThrow()
    expect(() => validateObligation({ ...base, dueOn: '2026-02-30' })).toThrow()
    expect(() => validateObligation({ ...base, amount: { minorUnits: 0, currency: 'TRY' } })).toThrow()
  })

  it('reserves only pending, active obligations and keeps currencies separate', () => {
    const positions = calculateSpendableByCurrency(
      [{ currency: 'TRY', minorUnits: 5000000 }, { currency: 'USD', minorUnits: 10000 }],
      [base, { ...base, id: 'paid', status: 'paid' }, { ...base, id: 'usd', amount: { minorUnits: 2000, currency: 'USD' } }, { ...base, id: 'deleted', deleted_at: '2026-12-09T11:00:00.000Z' }]
    )
    expect(positions).toEqual([
      { currency: 'TRY', balanceMinorUnits: 5000000, reservedMinorUnits: 1250000, spendableMinorUnits: 3750000 },
      { currency: 'USD', balanceMinorUnits: 10000, reservedMinorUnits: 2000, spendableMinorUnits: 8000 }
    ])
  })

  it('shows negative spendable money when obligations exceed balances', () => {
    expect(calculateSpendableByCurrency([{ currency: 'TRY', minorUnits: 1000 }], [base])[0].spendableMinorUnits).toBe(-1249000)
  })

  it('rejects unsafe input and aggregate overflow instead of silently rounding balances', () => {
    expect(() => calculateSpendableByCurrency([{ currency: 'TRY', minorUnits: Number.MAX_SAFE_INTEGER + 1 }], [])).toThrow(RangeError)
    expect(() => calculateSpendableByCurrency([
      { currency: 'TRY', minorUnits: Number.MAX_SAFE_INTEGER },
      { currency: 'TRY', minorUnits: 1 }
    ], [])).toThrow(RangeError)
    expect(() => calculateSpendableByCurrency(
      [{ currency: 'TRY', minorUnits: Number.MAX_SAFE_INTEGER }],
      [
        { ...base, id: 'huge-1', amount: { minorUnits: Number.MAX_SAFE_INTEGER, currency: 'TRY' } },
        { ...base, id: 'huge-2', amount: { minorUnits: 1, currency: 'TRY' } }
      ]
    )).toThrow(RangeError)
  })
})
