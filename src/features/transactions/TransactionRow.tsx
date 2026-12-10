import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Pencil, Trash2 } from 'lucide-react'
import type { FinancialAccount } from '../../domain/account'
import type { FinancialCategory } from '../../domain/category'
import type { FinancialTransaction } from '../../domain/transaction'
import { formatMoney } from '../../domain/money'

interface TransactionRowProps {
  item: FinancialTransaction
  accounts: FinancialAccount[]
  categories: FinancialCategory[]
  onDelete: (id: string) => void
  onEdit: (transaction: FinancialTransaction) => void
}

export function TransactionRow({ item, accounts, categories, onDelete, onEdit }: TransactionRowProps) {
  const income = item.kind === 'income'
  const transfer = item.kind === 'transfer'
  const account = accounts.find(candidate => candidate.id === item.accountId)
  const destination = accounts.find(candidate => candidate.id === item.destinationAccountId)
  const category = categories.find(candidate => candidate.id === item.categoryId)
  const splitCategories = (item.splits ?? []).map(split => categories.find(candidate => candidate.id === split.categoryId)?.name ?? 'Kategorisiz')
  return <div className="transaction-row">
    <div className={'transaction-symbol ' + (transfer ? 'transfer' : income ? 'income' : 'expense')}>{transfer ? <ArrowLeftRight size={17} /> : income ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}</div>
    <div className="transaction-info"><b>{item.title}</b><span>{transfer ? (account?.name ?? 'Hesap') + ' → ' + (destination?.name ?? 'Hedef hesap') : (account?.name ?? 'Hesap')}{item.splits?.length ? ' · '+splitCategories.join(' + ') : item.categoryId ? ' · ' + (category?.name ?? item.categoryId) : ''}{item.tags?.length ? ' · '+item.tags.map(tag=>'#'+tag).join(' ') : ''} · {new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Istanbul' }).format(new Date(item.occurredAt))}</span></div>
    <strong className={transfer ? 'amount-transfer' : income ? 'amount-positive' : 'amount-negative'}>{transfer ? '' : income ? '+' : '−'}{formatMoney(item.amount)}</strong>
    <button className="delete-button" onClick={() => onEdit(item)} aria-label={item.title + ' işlemini düzenle'}><Pencil size={14} /></button>
    <button className="delete-button" onClick={() => onDelete(item.id)} aria-label={item.title + ' işlemini sil'}><Trash2 size={15} /></button>
  </div>
}
