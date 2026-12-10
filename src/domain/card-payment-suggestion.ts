import type { FinancialAccount } from './account'
import { calculateAccountBalance } from './account'
import type { FinancialTransaction } from './transaction'
import type { CardStatementSummary } from './card-statement'

export interface CardPaymentSuggestion { cardAccountId: string; sourceAccountId: string; dueOn: string; amountMinorUnits: number; currency: string; title: string; isFullStatement: boolean }

/** Suggests only a same-currency active source account with enough recorded balance. */
export function suggestCardPayment(statement: CardStatementSummary, card: FinancialAccount, accounts: FinancialAccount[], transactions: FinancialTransaction[] = []): CardPaymentSuggestion | null {
  if (card.id !== statement.accountId || card.type !== 'credit' || statement.statementBalanceMinorUnits <= 0) return null
  const source = accounts
    .filter(item=>item.id!==card.id&&item.type!=='credit'&&item.deleted_at===null&&item.archivedAt==null&&item.openingBalance.currency===statement.currency)
    .filter(item=>calculateAccountBalance(item,transactions)>=statement.statementBalanceMinorUnits)
    .sort((a,b)=>a.name.localeCompare(b.name,'tr'))[0]
  if (!source) return null
  return { cardAccountId:card.id, sourceAccountId:source.id, dueOn:statement.paymentDueDate, amountMinorUnits:statement.statementBalanceMinorUnits, currency:statement.currency, title:card.name+' ekstre ödemesi', isFullStatement:true }
}
