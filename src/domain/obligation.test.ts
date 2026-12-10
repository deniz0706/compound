import { describe, expect, it } from 'vitest'
import { calculateRecurringSoftReservations, calculateSpendableByCurrency, validateObligation, type FinancialObligation } from './obligation'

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


  it('soft-reserves upcoming recurring expenses but excludes duplicates and credit-card spending', () => {
    const account = { id: 'bank', created_at: '', updated_at: '', deleted_at: null, owner_id: null, name: 'Banka', type: 'bank' as const, openingBalance: { minorUnits: 100000, currency: 'TRY' as const }, institution: null }
    const card = { ...account, id: 'card', type: 'credit' as const }
    const occurrences = [
      { templateId: '1', title: 'Kira', kind: 'expense' as const, amount: { minorUnits: 1250000, currency: 'TRY' as const }, accountId: 'bank', destinationAccountId: null, dueOn: '2026-12-15' },
      { templateId: '2', title: 'Elektrik', kind: 'expense' as const, amount: { minorUnits: 10000, currency: 'TRY' as const }, accountId: 'bank', destinationAccountId: null, dueOn: '2026-12-18' },
      { templateId: '3', title: 'Kart aboneliği', kind: 'expense' as const, amount: { minorUnits: 9000, currency: 'TRY' as const }, accountId: 'card', destinationAccountId: null, dueOn: '2026-12-20' }
    ]
    const reserves = calculateRecurringSoftReservations(occurrences, [base], [account, card], '2026-12-10', '2026-12-31')
    expect(reserves.map(item => item.minorUnits)).toEqual([10000])
    expect(calculateSpendableByCurrency([{ currency: 'TRY', minorUnits: 100000 }], [base], reserves)[0].reservedMinorUnits).toBe(1260000)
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
