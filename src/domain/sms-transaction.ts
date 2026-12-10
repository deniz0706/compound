import { parseBankAmount } from './statement-import'
import type { CurrencyCode } from './money'

export interface SmsTransactionDraft { title: string; amountMinorUnits: number; currency: CurrencyCode; cardLast4: string | null; direction: 'expense' | 'income'; confidence: 'high' | 'medium' | 'low'; sourceText: string }

function cleanMerchant(value: string): string {
  return value
    .replace(/^\\s*(?:(?:tutarında|tutarinda|tutarı|tutari|işlem tutarı|islem tutari)\\s*)+/i, '')
    .replace(/\\s+(?:(?:harcaması|harcamasi|harcama|alışverişi|alisverisi|işlemi|islemi)(?:\\s+(?:yaptınız|yaptiniz|gerçekleşti|gerceklesti|oldu))?|yaptınız|yaptiniz|gerçekleşti|gerceklesti|oldu|çekildi|cekildi|ile ödendi|ile odendi)\\s*$/i, '')
    .replace(/^(?:kartınızla|kartinizla|kartınızdan|kartinizdan|hesabınızdan|hesabinizdan)\\s*/i, '')
    .replace(/\\s+(?:işleminde|isleminde|harcamasında|harcamasinda)\\s*$/i, '')
    .replace(/^[\\s:;,.-]+|[\\s:;,.-]+$/g, '')
    .replace(/\\s+/g, ' ')
    .trim()
}

export function parseBankSms(input: string, currency: CurrencyCode = 'TRY'): SmsTransactionDraft | null {
  const text = input.trim()
  if (!text) return null
  const amountMatch = text.match(/(?:₺|TL|TRY)\\s*([0-9.,]+)|([0-9.,]+)\\s*(?:₺|TL|TRY)/i)
  if (!amountMatch) return null
  let amountMinorUnits: number
  try { amountMinorUnits = Math.abs(parseBankAmount(amountMatch[1] ?? amountMatch[2])) } catch { return null }
  if (!amountMinorUnits) return null

  const cardLast4 = text.match(/(?:\\*{2,}|x{2,}|son\\s*4|ending)\\s*(\\d{4})|(\\d{4})\\s+ile\\s+biten/i)?.slice(1).find(Boolean) ?? null
  const direction = /iade|hesabınıza|hesabiniza|alacak|ödeme alındı|odeme alindi|gelen havale/i.test(text) ? 'income' : 'expense'
  const beforeAmount = text.slice(0, amountMatch.index)
    .replace(/\\b\\d{4}\\s+ile\\s+biten\\b/gi, '')
    .replace(/(?:kartınızla|kartinizla|kartınızdan|kartinizdan|hesabınızdan|hesabinizdan)/gi, '')
    .trim()
  const afterAmount = text.slice((amountMatch.index ?? 0) + amountMatch[0].length)

  const beforeCandidate = beforeAmount
    .split(/[.!\\n]/).pop()
    ?.replace(/\\b(?:işleminde|isleminde|tutarında|tutarinda)\\b/gi, '')
    .trim() ?? ''
  const afterCandidate = afterAmount.split(/[.!?\\n]/)[0] ?? ''
  const merchant = cleanMerchant(beforeCandidate) || cleanMerchant(afterCandidate)
  const title = merchant.slice(0, 80) || 'SMS işlemi'
  const confidence = cardLast4 && title !== 'SMS işlemi' ? 'high' : title !== 'SMS işlemi' ? 'medium' : 'low'
  return { title, amountMinorUnits, currency, cardLast4, direction, confidence, sourceText: text }
}
