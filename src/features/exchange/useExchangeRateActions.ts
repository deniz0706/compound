import type { FormEvent } from 'react'
import type { FinancialAccount } from '../../domain/account'
import { newRecordMetadata } from '../../domain/record'
import { parseExchangeRateInput, type ExchangeRate } from '../../domain/exchange-rate'
import type { CurrencyCode } from '../../domain/money'
import { fetchFrankfurterReferenceRates } from '../../infrastructure/frankfurter-provider'

interface Params {
  accounts: FinancialAccount[]
  rateSyncing: boolean
  rateBaseCurrency: string
  rateQuoteCurrency: string
  rateValue: string
  rateEffectiveAt: string
  rateSourceLabel: string
  setRateSyncing: (value: boolean) => void
  setRateSyncMessage: (value: string) => void
  setRateValue: (value: string) => void
  setError: (value: string) => void
  save: (rate: ExchangeRate) => Promise<void>
  saveProviderSnapshot: (rates: ExchangeRate[]) => Promise<void>
  remove: (id: string) => Promise<void>
  reload: () => Promise<void>
}

export function useExchangeRateActions(params: Params) {
  async function deleteExchangeRate(id: string) {
    await params.remove(id)
    await params.reload()
  }

  async function syncReferenceRates() {
    if (params.rateSyncing) return
    params.setRateSyncing(true)
    params.setRateSyncMessage('')
    params.setError('')
    try {
      const currencies = [...new Set(['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD', ...params.accounts.map(account => account.openingBalance.currency)])]
      const rates = await fetchFrankfurterReferenceRates('TRY', currencies)
      await params.saveProviderSnapshot(rates)
      const observationDate = rates.reduce((latest, rate) => rate.effectiveAt > latest ? rate.effectiveAt : latest, rates[0].effectiveAt)
      params.setRateSyncMessage(`${rates.length} ECB referans kuru güncellendi. Veri tarihi: ${new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(observationDate))}.`)
      await params.reload()
    } catch (cause) {
      params.setRateSyncMessage(cause instanceof Error ? cause.message : 'Referans kurları güncellenemedi.')
    } finally {
      params.setRateSyncing(false)
    }
  }

  async function saveExchangeRate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    params.setError('')
    try {
      if (params.rateBaseCurrency === params.rateQuoteCurrency) throw new Error('Kur için iki farklı para birimi seç.')
      const effectiveDate = new Date(params.rateEffectiveAt)
      if (!Number.isFinite(effectiveDate.getTime())) throw new Error('Geçerli bir kur tarihi seç.')
      const now = new Date()
      const rate: ExchangeRate = {
        ...newRecordMetadata(now),
        baseCurrency: params.rateBaseCurrency as CurrencyCode,
        quoteCurrency: params.rateQuoteCurrency as CurrencyCode,
        rateScaled: parseExchangeRateInput(params.rateValue),
        effectiveAt: effectiveDate.toISOString(),
        source: 'manual',
        sourceLabel: params.rateSourceLabel.trim() || 'Manuel giriş'
      }
      await params.save(rate)
      params.setRateValue('')
      await params.reload()
    } catch (cause) {
      params.setError(cause instanceof Error ? cause.message : 'Kur kaydedilemedi.')
    }
  }

  return { deleteExchangeRate, syncReferenceRates, saveExchangeRate }
}
