import { parseBankAmount } from './statement-import'
import type { CurrencyCode } from './money'

export interface SmsTransactionDraft { title: string; amountMinorUnits: number; currency: CurrencyCode; cardLast4: string | null; direction: 'expense' | 'income'; confidence: 'high' | 'medium' | 'low'; sourceText: string }

export function parseBankSms(input: string, currency: CurrencyCode = 'TRY'): SmsTransactionDraft | null {
  const text = input.trim()
  if (!text) return null
  const amountMatch = text.match(/(?:₺|TL|TRY)\\s*([0-9.,]+)|([0-9.,]+)\\s*(?:₺|TL|TRY)/i)
  if (!amountMatch) return null
  let amountMinorUnits: number
  try { amountMinorUnits = Math.abs(parseBankAmount(amountMatch[1] ?? amountMatch[2])) } catch { return null }
  if (!amountMinorUnits) return null
  const cardLast4 = text.match(/(?:\\*{2,}|x{2,}|son\\s*4|ending)\\s*(\\d{4})|(\\d{4})\\s+ile\\s+biten/i)?.slice(1).find(Boolean) ?? null
  const direction = /iade|hesabınıza|alacak|ödeme alındı|gelen havale/i.test(text) ? 'income' : 'expense'
  const beforeAmount = text.slice(0, amountMatch.index).replace(/(?:\\d{4}\\s+ile\\s+biten|kartınızla|kartinizla|kartınızdan|kartinizdan|hesabınızdan|hesabinizdan|tutarında|tutarinda|işleminde|isleminde)/gi, '').trim()
  const afterAmount = text.slice((amountMatch.index ?? 0) + amountMatch[0].length)
  const merchant = (beforeAmount.split(/[.!\\n]/).pop() ?? '').trim() || (afterAmount.split(/[.!\\n]/)[0] ?? '').trim()
  const title = merchant.replace(/(?:işlem|harcama|alışveriş|alisveris)[:：-]?/gi, '').trim().slice(0,80) || 'SMS işlemi'
  const confidence = cardLast4 && title !== 'SMS işlemi' ? 'high' : title !== 'SMS işlemi' ? 'medium' : 'low'
  return { title, amountMinorUnits, currency, cardLast4, direction, confidence, sourceText:text }
}
