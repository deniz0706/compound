import type { Dispatch, FormEvent, SetStateAction } from 'react'
import type { FinancialAccount, AccountType } from '../../domain/account'
import type { CurrencyCode } from '../../domain/money'
import { parseMoneyInput } from '../../domain/money'
import { newRecordMetadata } from '../../domain/record'

interface Params {
  accountName: string
  accountOpening: string
  accountCurrency: CurrencyCode
  accountType: AccountType
  cardClosingDay: string
  cardDueDay: string
  cardMinimumPercent: string
  setAccountName: Dispatch<SetStateAction<string>>
  setAccountOpening: Dispatch<SetStateAction<string>>
  setShowAccountForm: Dispatch<SetStateAction<boolean>>
  setError: (message: string) => void
  persistAccount: (account: FinancialAccount) => Promise<void>
  archiveAccount: (id: string) => Promise<void>
  permanentlyDeleteAccountRecord: (id: string) => Promise<void>
  restoreAccountRecord: (id: string) => Promise<void>
  reload: () => Promise<void>
}

export function useAccountActions(params: Params) {
  const saveAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    params.setError('')
    try {
      const openingBalance = parseMoneyInput(params.accountOpening, params.accountCurrency)
      if (openingBalance.minorUnits < 0) throw new Error('Açılış bakiyesi negatif olamaz.')
      const account: FinancialAccount = {
        ...newRecordMetadata(), name: params.accountName.trim(), type: params.accountType,
        openingBalance, institution: null,
        ...(params.accountType === 'credit' ? {
          statementClosingDay: Number(params.cardClosingDay),
          paymentDueDay: Number(params.cardDueDay),
          minimumPaymentPercent: Number(params.cardMinimumPercent)
        } : {})
      }
      await params.persistAccount(account)
      params.setAccountName('')
      params.setAccountOpening('0')
      params.setShowAccountForm(false)
      await params.reload()
    } catch (cause) {
      params.setError(cause instanceof Error ? cause.message : 'Hesap kaydedilemedi.')
    }
  }

  const deleteAccount = async (id: string) => { await params.archiveAccount(id); await params.reload() }
  const permanentlyDeleteAccount = async (id: string) => { await params.permanentlyDeleteAccountRecord(id); await params.reload() }
  const restoreAccount = async (id: string) => { await params.restoreAccountRecord(id); await params.reload() }

  return { saveAccount, deleteAccount, permanentlyDeleteAccount, restoreAccount }
}
