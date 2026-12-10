import { describe, expect, it } from 'vitest'
import { parseBankSms } from './sms-transaction'

describe('bank SMS parsing', () => {
  it('extracts amount, merchant, last four and direction when merchant precedes amount', () => {
    const draft = parseBankSms('1234 ile biten kartınızla MARKET ISTANBUL işleminde 245,90 TL harcama yaptınız.')
    expect(draft).toMatchObject({ title: 'MARKET ISTANBUL', amountMinorUnits: 24590, cardLast4: '1234', direction: 'expense' })
  })

  it('cleans Turkish suffixes and transaction boilerplate when merchant follows amount', () => {
    const draft = parseBankSms('1234 ile biten kartınızla 245,90 TL tutarında MARKET harcaması yaptınız.')
    expect(draft).toMatchObject({ title: 'MARKET', amountMinorUnits: 24590, cardLast4: '1234', direction: 'expense' })
  })

  it('recognizes refunds and returns null for unrelated messages', () => {
    expect(parseBankSms('Hesabınıza 1.250,00 TL iade edildi.')).toMatchObject({ amountMinorUnits: 125000, direction: 'income' })
    expect(parseBankSms('Paketiniz kargoya verildi.')).toBeNull()
  })
})
