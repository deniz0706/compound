import type { FinancialTransaction } from './transaction'
import { normalizeTitle } from './categorization'

export interface SubscriptionSuggestion { title: string; accountId: string; currency: string; typicalAmountMinorUnits: number; transactionIds: string[]; intervalDays: number; confidence: number }

export function detectSubscriptionCandidates(transactions: FinancialTransaction[]): SubscriptionSuggestion[] {
  const groups = new Map<string, FinancialTransaction[]>()
  for (const item of transactions) {
    if (item.deleted_at !== null || item.kind !== 'expense' || !item.title.trim()) continue
    const key = [item.accountId, item.amount.currency, normalizeTitle(item.title)].join('|')
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  const suggestions: SubscriptionSuggestion[] = []
  for (const group of groups.values()) {
    const sorted = [...group].sort((a,b)=>a.occurredAt.localeCompare(b.occurredAt))
    if (sorted.length < 3) continue
    const gaps: number[] = []
    for (let i=1;i<sorted.length;i+=1) {
      const days = (Date.parse(sorted[i].occurredAt)-Date.parse(sorted[i-1].occurredAt))/86400000
      if (Number.isFinite(days)) gaps.push(Math.round(days))
    }
    if (gaps.length < 2) continue
    const average = Math.round(gaps.reduce((a,b)=>a+b,0)/gaps.length)
    if (average < 25 || average > 35 || gaps.some(day=>day<20 || day>40)) continue
    const amounts = sorted.map(item=>item.amount.minorUnits)
    const typical = Math.round(amounts.reduce((a,b)=>a+b,0)/amounts.length)
    if (amounts.some(amount=>Math.abs(amount-typical)*100>typical*10)) continue
    suggestions.push({ title:sorted[sorted.length-1].title, accountId:sorted[0].accountId, currency:sorted[0].amount.currency, typicalAmountMinorUnits:typical, transactionIds:sorted.map(item=>item.id), intervalDays:average, confidence:Math.min(0.99,0.65+sorted.length*0.06) })
  }
  return suggestions.sort((a,b)=>b.confidence-a.confidence)
}
