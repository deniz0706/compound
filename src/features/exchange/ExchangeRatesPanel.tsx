import type { FormEventHandler } from 'react'
import { Coins, Trash2 } from 'lucide-react'
import type { ExchangeRate } from '../../domain/exchange-rate'

interface ExchangeRatesPanelProps {
  exchangeRates: ExchangeRate[]
  baseCurrency: string
  setBaseCurrency: (value: string) => void
  quoteCurrency: string
  setQuoteCurrency: (value: string) => void
  rateValue: string
  setRateValue: (value: string) => void
  effectiveAt: string
  setEffectiveAt: (value: string) => void
  sourceLabel: string
  setSourceLabel: (value: string) => void
  onSubmit: FormEventHandler<HTMLFormElement>
  syncing: boolean
  syncMessage: string
  onSync: () => void
  onDelete: (id: string) => void
}

const currencies = ['TRY', 'USD', 'EUR', 'XAU', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD']

function formatRate(valueScaled: bigint): string {
  const whole = valueScaled / 100_000_000n
  const fraction = (valueScaled % 100_000_000n).toString().padStart(8, '0').replace(/0+$/, '')
  return fraction ? `${whole}.${fraction}` : whole.toString()
}

function getReciprocalRate(rateScaled: number): string {
  const scale = 100_000_000n
  return formatRate((scale * scale + BigInt(rateScaled) / 2n) / BigInt(rateScaled))
}

export function ExchangeRatesPanel({
  exchangeRates,
  baseCurrency,
  setBaseCurrency,
  quoteCurrency,
  setQuoteCurrency,
  rateValue,
  setRateValue,
  effectiveAt,
  setEffectiveAt,
  sourceLabel,
  setSourceLabel,
  onSubmit,
  syncing,
  syncMessage,
  onSync,
  onDelete
}: ExchangeRatesPanelProps) {
  return <>
    <div className="section-heading section-heading-top"><div><h2>Döviz kurları</h2><p>Kur değerlerini tarihleriyle kaydet; geçmiş hesaplamalarda doğru snapshot kullanılabilsin.</p></div></div>
    <form className="entry-form" onSubmit={onSubmit}>
      <div className="form-heading"><div><h3>Manuel kur ekle</h3><p>1 birim temel para biriminin kaç birim karşılık para ettiğini gir.</p></div></div>
      <div className="form-row">
        <label>Temel para birimi<select value={baseCurrency} onChange={event => setBaseCurrency(event.target.value)}>{currencies.map(code => <option key={code} value={code}>{code}</option>)}</select></label>
        <label>Karşılık para birimi<select value={quoteCurrency} onChange={event => setQuoteCurrency(event.target.value)}>{currencies.map(code => <option key={code} value={code}>{code}</option>)}</select></label>
      </div>
      <div className="form-row">
        <label>Kur (1 {baseCurrency} = ? {quoteCurrency})<input inputMode="decimal" value={rateValue} onChange={event => setRateValue(event.target.value)} placeholder="Örn. 32,125" required /></label>
        <label>Geçerlilik tarihi<input type="datetime-local" value={effectiveAt} onChange={event => setEffectiveAt(event.target.value)} required /></label>
      </div>
      <label>Kaynak / not<input value={sourceLabel} onChange={event => setSourceLabel(event.target.value)} placeholder="Örn. Banka alış kuru" maxLength={80} /></label>
      <div className="form-actions"><button className="primary-button" type="submit">Kuru kaydet</button></div>
    </form>
    <div className="section-heading"><div><h2>Kur geçmişi</h2><p>{exchangeRates.length} kayıt · En yeni geçerlilik tarihinden başlayarak</p></div><button className="secondary-button" type="button" onClick={onSync} disabled={syncing}>{syncing ? 'Kurlar alınıyor…' : 'Güncel kurları al'}</button></div>
    {syncMessage && <div className="budget-note" role="status">{syncMessage}</div>}
    {exchangeRates.length ? <div className="account-list">{exchangeRates.map(rate => <article className="account-item" key={rate.id}><div className="account-symbol"><Coins size={19} /></div><div className="account-info"><div className="exchange-rate-directions"><b>1 {rate.baseCurrency} = {formatRate(BigInt(rate.rateScaled))} {rate.quoteCurrency}</b><b>1 {rate.quoteCurrency} = {getReciprocalRate(rate.rateScaled)} {rate.baseCurrency}</b></div><span>{new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(rate.effectiveAt))} · {rate.sourceLabel ?? 'Manuel giriş'}</span></div><button className="delete-button" onClick={() => onDelete(rate.id)} aria-label="Kur kaydını sil"><Trash2 size={15} /></button></article>)}</div> : <div className="empty-state"><div className="empty-icon"><Coins size={21} /></div><b>Henüz kur kaydı yok</b><span>İlk döviz kurunu ekleyerek tarihsel kur geçmişini oluşturmaya başla.</span></div>}
    <div className="budget-note">Otomatik kurlar Frankfurter üzerinden ECB günlük referans serisinden alınır; bunlar banka alış/satış fiyatı değildir. Her kayıt gözlem tarihini korur ve net varlık geçmişinde yalnızca ilgili tarihte geçerli kur kullanılır. Manuel kurlar da ayrıca saklanır. <a href="https://frankfurter.dev/" target="_blank" rel="noreferrer">Kaynak ve yöntem</a>.</div>
  </>
}
