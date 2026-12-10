import { useState } from 'react'
import type { FinancialAccount } from '../../domain/account'
import type { FinancialTransaction } from '../../domain/transaction'
import { newRecordMetadata } from '../../domain/record'
import { createMoney } from '../../domain/money'
import { parseBankSms } from '../../domain/sms-transaction'
import { detectSubscriptionCandidates } from '../../domain/subscription-detection'
import { calculateReconciliation } from '../../domain/reconciliation'
import { buildLatestCardStatement } from '../../domain/card-statement'
import { suggestCardPayment } from '../../domain/card-payment-suggestion'
import type { SubscriptionSuggestion } from '../../domain/subscription-detection'
import type { RecurringTransaction } from '../../domain/recurring-transaction'
import { localDateString } from '../../domain/date'

interface Props {
 accounts:FinancialAccount[]
 transactions:FinancialTransaction[]
 onSave:(item:FinancialTransaction)=>Promise<void>
 onArchive:(id:string)=>Promise<void>
 onUnarchive:(id:string)=>Promise<void>
 onCreateRecurring:(suggestion:SubscriptionSuggestion)=>Promise<void>
}
export function AccountMaintenancePanel({accounts,transactions,onSave,onArchive,onUnarchive,onCreateRecurring}:Props){
 const [sms,setSms]=useState(''),[smsAccount,setSmsAccount]=useState(''),[smsDraft,setSmsDraft]=useState<ReturnType<typeof parseBankSms>>(null),[smsMessage,setSmsMessage]=useState('')
 const [actual,setActual]=useState<Record<string,string>>({}),[message,setMessage]=useState('')
 const subscriptions=detectSubscriptionCandidates(transactions)
 async function saveSms(){
  if(!smsDraft||!smsAccount)return
  const account=accounts.find(item=>item.id===smsAccount)
  if(!account)return
  const item:FinancialTransaction={...newRecordMetadata(),kind:smsDraft.direction,amount:createMoney(smsDraft.amountMinorUnits,smsDraft.currency),title:smsDraft.title,categoryId:null,accountId:account.id,destinationAccountId:null,occurredAt:new Date().toISOString(),note:'SMS metninden oluşturuldu · onaylandı'}
  await onSave(item);setSms('');setSmsDraft(null);setSmsMessage('SMS taslağı işlem olarak kaydedildi.')
 }
 async function reconcile(account:FinancialAccount){
  try{
   const input=actual[account.id]??''
   const digits=account.openingBalance.currency==='JPY'||account.openingBalance.currency==='KRW'?0:2
   const normalized=input.trim().replace(/\./g,'').replace(',','.')
   if(!/^\d+(?:\.\d{1,2})?$/.test(normalized))throw new Error('Gerçek bakiyeyi 1.234,56 biçiminde gir.')
   const parts=normalized.split('.')
   const minor=Number(parts[0])*10**digits+Number((parts[1]??'').padEnd(digits,'0')||'0')
   if(!Number.isSafeInteger(minor))throw new Error('Bakiye güvenli sınırı aşıyor.')
   const result=calculateReconciliation(account,transactions,minor)
   if(!result.needsAdjustment){setMessage(account.name+': fark yok.');return}
   const increase=account.type==='credit'?! (result.differenceMinorUnits>0):result.differenceMinorUnits>0
   const amount=Math.abs(result.differenceMinorUnits)
   const item:FinancialTransaction={...newRecordMetadata(),kind:increase?'income':'expense',amount:createMoney(amount,account.openingBalance.currency),title:'Bakiye mutabakat düzeltmesi',categoryId:null,accountId:account.id,destinationAccountId:null,occurredAt:new Date().toISOString(),note:'Mutabakat farkı: '+result.differenceMinorUnits+' minor units'}
   await onSave(item);setMessage(account.name+': '+result.differenceMinorUnits+' kuruş fark düzeltme işlemiyle kaydedildi.')
  }catch(error){setMessage(error instanceof Error?error.message:'Mutabakat uygulanamadı.')}
 }
 return <div className="phase2-tools">
  <section className="panel-card">
   <div className="panel-title"><div><h2>SMS / bildirim metninden işlem taslağı</h2><p>Metni yapıştır; tutar ve kart bilgisi çıkarılsın, sen onayla.</p></div></div>
   <label>Banka mesajı<textarea rows={3} value={sms} onChange={event=>{setSms(event.target.value);setSmsDraft(null);setSmsMessage('')}} placeholder="1234 ile biten kartınızla ... 245,90 TL harcama yaptınız."/></label>
   <button type="button" className="subtle-button" onClick={()=>{const draft=parseBankSms(sms);setSmsDraft(draft);setSmsMessage(draft?'Taslak bulundu. İşlem kaydedilmeden önce kontrol et.':'Mesajdan tutar çıkarılamadı.')}}>Mesajı çözümle</button>
   {smsDraft&&<div className="allocation-result"><b>{smsDraft.title}</b><span>{(smsDraft.amountMinorUnits/100).toLocaleString('tr-TR',{minimumFractionDigits:2})} {smsDraft.currency} · {smsDraft.direction==='expense'?'Gider':'Gelir'} · Kart son 4: {smsDraft.cardLast4??'bulunamadı'} · Güven: {smsDraft.confidence}</span><label>İşlenecek hesap<select value={smsAccount} onChange={event=>setSmsAccount(event.target.value)}><option value="">Hesap seç</option>{accounts.filter(item=>item.archivedAt==null&&item.openingBalance.currency===smsDraft.currency).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><button type="button" className="primary-button" disabled={!smsAccount} onClick={()=>void saveSms()}>Kontrol ettim, işlemi kaydet</button></div>}
   {smsMessage&&<p className="form-hint" role="status">{smsMessage}</p>}
  </section>
  <section className="panel-card">
   <div className="panel-title"><div><h2>Abonelik ve tekrar tespiti</h2><p>Aynı açıklama, yaklaşık aylık aralık ve ±%10 tutar koşulu.</p></div><span>{subscriptions.length}</span></div>
   {subscriptions.length?subscriptions.map(item=><article className="audit-issue" key={item.accountId+item.title}><div><b>{item.title}</b><small>{item.transactionIds.length} tekrar · ortalama {item.intervalDays} gün · yaklaşık {(item.typicalAmountMinorUnits/100).toLocaleString('tr-TR',{minimumFractionDigits:2})} {item.currency}</small></div>{accounts.find(account=>account.id===item.accountId&&account.archivedAt==null)?<button type="button" className="subtle-button" onClick={()=>void onCreateRecurring(item)}>Aylık şablon oluştur</button>:<span>Hesap arşivli</span>}</article>):<p className="budget-note">Henüz yeterli düzenli işlem bulunamadı. En az 3 benzer gider gerekli.</p>}
  </section>
  <section className="panel-card">
   <div className="panel-title"><div><h2>Bakiye mutabakatı</h2><p>Gerçek bakiyeyi gir; farkı ayrı düzeltme işlemi olarak kaydet.</p></div></div>
   {accounts.filter(item=>item.archivedAt==null).map(account=><div className="unassigned-row" key={account.id}><span>{account.name}</span><input inputMode="decimal" value={actual[account.id]??''} onChange={event=>setActual(current=>({...current,[account.id]:event.target.value}))} placeholder="Gerçek bakiye"/><button type="button" className="subtle-button" onClick={()=>void reconcile(account)}>Mutabakat</button></div>)}
   {message&&<p className="form-hint" role="status">{message}</p>}
  </section>
  <section className="panel-card">
   <div className="panel-title"><div><h2>Kart ödeme önerileri</h2><p>Son kapanan ekstre borcunu son ödeme tarihine göre göster.</p></div></div>
   {accounts.filter(item=>item.type==='credit'&&item.archivedAt==null).map(card=>{const statement=buildLatestCardStatement(card,transactions);const suggestion=statement?suggestCardPayment(statement,card,accounts,transactions):null;return <article className="audit-issue" key={card.id}><div><b>{card.name}</b><small>{suggestion?statement?.paymentDueDate+' · '+(suggestion.amountMinorUnits/100).toLocaleString('tr-TR',{minimumFractionDigits:2})+' '+suggestion.currency+' · '+(accounts.find(item=>item.id===suggestion.sourceAccountId)?.name??'Kaynak hesap'): 'Ekstre bilgisi veya pozitif borç bulunamadı.'}</small></div>{suggestion?<button type="button" className="subtle-button" onClick={()=>void onSave({...newRecordMetadata(),kind:'transfer',amount:createMoney(suggestion.amountMinorUnits,suggestion.currency),title:suggestion.title,categoryId:null,accountId:suggestion.sourceAccountId,destinationAccountId:suggestion.cardAccountId,occurredAt:new Date().toISOString(),note:'Kart ekstresi ödeme önerisi · bankada ödeme yapıldığı ayrıca doğrulanmalı'})}>Ödemeyi COMPOUND’a kaydet</button>:<span>—</span>}</article>})}
  </section>
  <section className="panel-card">
   <div className="panel-title"><div><h2>Hesap arşivi</h2><p>Hesap silinmez; işlem geçmişi korunarak pasife alınır.</p></div></div>
   {accounts.map(account=><article className="audit-issue" key={account.id}><div><b>{account.name}</b><small>{account.archivedAt?'Arşivlendi':'Aktif'}</small></div>{account.archivedAt?<button className="subtle-button" type="button" onClick={()=>void onUnarchive(account.id)}>Geri yükle</button>:<button className="subtle-button" type="button" onClick={()=>void onArchive(account.id)}>Arşivle</button>}</article>)}
  </section>
 </div>
}