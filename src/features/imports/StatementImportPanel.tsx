import { useEffect, useMemo, useState } from 'react'
import type { FinancialAccount } from '../../domain/account'
import type { FinancialTransaction } from '../../domain/transaction'
import type { FinancialCategory } from '../../domain/category'
import type { CategoryRule } from '../../domain/categorization'
import { buildImportedTransactions, previewStatementImport, type BankProfile, type StatementPreview } from '../../domain/statement-import'

interface Props {
  accounts: FinancialAccount[]
  transactions: FinancialTransaction[]
  categories: FinancialCategory[]
  rules: CategoryRule[]
  onImport: (items: FinancialTransaction[]) => Promise<void>
  onUndo: (batchId: string) => Promise<number>
}

export function StatementImportPanel({ accounts, transactions, categories, rules, onImport, onUndo }: Props) {
  const [accountId,setAccountId]=useState(accounts.find(item=>item.archivedAt==null&&item.type!=='credit')?.id ?? '')
  const [csv,setCsv]=useState('')
  const [delimiter,setDelimiter]=useState<';'|','|'\t'>(';')
  const [dateFormat,setDateFormat]=useState<'dd.MM.yyyy'|'yyyy-MM-dd'>('dd.MM.yyyy')
  const [dateColumn,setDateColumn]=useState('0'),[titleColumn,setTitleColumn]=useState('1'),[amountColumn,setAmountColumn]=useState('2'),[kindColumn,setKindColumn]=useState('')
  const [amountConvention,setAmountConvention]=useState<'signed'|'separate-kind'>('signed')
  const [profileName,setProfileName]=useState('')
  const [savedProfiles,setSavedProfiles]=useState<BankProfile[]>([])
  const [selectedProfile,setSelectedProfile]=useState('')
  useEffect(()=>{try{const raw=localStorage.getItem('compound-bank-profiles');if(raw){const parsed=JSON.parse(raw) as BankProfile[];if(Array.isArray(parsed))setSavedProfiles(parsed.filter(item=>item&&typeof item.id==='string'&&typeof item.name==='string'&&item.columns))}}catch{setSavedProfiles([])}},[])
  const [preview,setPreview]=useState<StatementPreview|null>(null)
  const [message,setMessage]=useState('')
  const [busy,setBusy]=useState(false)
  const account=accounts.find(item=>item.id===accountId)
  const importBatches=useMemo(()=>{const grouped=new Map<string,FinancialTransaction[]>();for(const item of transactions){if(item.importBatchId){grouped.set(item.importBatchId,[...(grouped.get(item.importBatchId)??[]),item])}}return [...grouped.entries()].map(([id,items])=>({id,count:items.length,createdAt:items.reduce((latest,item)=>item.created_at>latest?item.created_at:latest,items[0].created_at)})).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))},[transactions])
  const profile:BankProfile=useMemo(()=>({id:'custom',name:'Özel banka profili',delimiter,columns:{date:Number(dateColumn),title:Number(titleColumn),amount:Number(amountColumn),...(kindColumn.trim()?{kind:Number(kindColumn)}:{})},dateFormat,amountConvention}),[delimiter,dateColumn,titleColumn,amountColumn,kindColumn,dateFormat,amountConvention])
  function saveProfile() {
    if(!profileName.trim()){setMessage('Profil adı gerekli.');return}
    const next=[...savedProfiles.filter(item=>item.id!==selectedProfile&&item.name!==profileName.trim()),{...profile,id:selectedProfile||crypto.randomUUID(),name:profileName.trim()}]
    setSavedProfiles(next);localStorage.setItem('compound-bank-profiles',JSON.stringify(next));setSelectedProfile(next[next.length-1].id);setMessage('Banka profili bu cihazda kaydedildi.')
  }
  function loadProfile(id:string) {
    setSelectedProfile(id);const saved=savedProfiles.find(item=>item.id===id);if(!saved)return
    setProfileName(saved.name);setDelimiter(saved.delimiter);setDateFormat(saved.dateFormat);setDateColumn(String(saved.columns.date));setTitleColumn(String(saved.columns.title));setAmountColumn(String(saved.columns.amount));setKindColumn(saved.columns.kind===undefined?'':String(saved.columns.kind));setAmountConvention(saved.amountConvention);setPreview(null)
  }
  function inspect() {
    setMessage('')
    try {
      if(!account) throw new Error('Önce aktif bir hesap seç.')
      const result=previewStatementImport(csv,profile,account,transactions,categories,rules,transactions)
      setPreview(result)
      setMessage('Önizleme hazır: '+result.readyCount+' yeni, '+result.duplicateCount+' yinelenen, '+result.invalidCount+' hatalı satır.')
    } catch(error) { setPreview(null);setMessage(error instanceof Error?error.message:'Ekstre okunamadı.') }
  }
  async function importRows() {
    if(!account||!preview||!preview.readyCount)return
    setBusy(true);setMessage('')
    try {
      const batchId=crypto.randomUUID()
      const items=buildImportedTransactions(preview,account,batchId)
      await onImport(items)
      setPreview(null);setCsv('')
      setMessage(items.length+' işlem tek seferde içe aktarıldı. Gerekirse son grubu geri alabilirsin.')
    } catch(error) {setMessage(error instanceof Error?error.message:'İçe aktarma başarısız; kayıt işlemi iptal edildi.')}
    finally {setBusy(false)}
  }
  async function undoBatch(batchId:string) {
    if(!batchId)return
    setBusy(true)
    try {const count=await onUndo(batchId);setMessage(count+' içe aktarılan işlem geri alındı.')}
    catch(error){setMessage(error instanceof Error?error.message:'Geri alma başarısız.')}
    finally{setBusy(false)}
  }
  return <section className="panel-card tool-panel statement-import-panel"><details className="tool-disclosure"><summary><span className="tool-disclosure-icon">⇧</span><span className="tool-disclosure-copy"><b>Banka ekstresi içe aktar</b><small>CSV / metin · önce önizleme, sonra tek atomik kayıt</small></span><span className="tool-disclosure-action">Aç</span></summary><div className="tool-disclosure-body">
    <p className="budget-note">Dosya cihazda işlenir. Banka bağlantısı kurulmaz. Türkçe tutar (1.234,56) ve gg.aa.yyyy tarih biçimi desteklenir.</p>
    <label>Hedef hesap<select value={accountId} onChange={event=>{setAccountId(event.target.value);setPreview(null)}}><option value="">Hesap seç</option>{accounts.filter(item=>item.type!=='credit'&&item.archivedAt==null).map(item=><option key={item.id} value={item.id}>{item.name} · {item.openingBalance.currency}</option>)}</select></label>
    <label>CSV dosyası seç<input type="file" accept=".csv,text/csv,text/plain" onChange={async event=>{const file=event.target.files?.[0];if(file){setCsv(await file.text());setPreview(null);setMessage(file.name+' yüklendi. Sütunları kontrol edip önizleme oluştur.')}}}/></label>
    <label>Ekstre metni<textarea rows={6} value={csv} onChange={event=>{setCsv(event.target.value);setPreview(null)}} placeholder={'Tarih;Açıklama;Tutar\n01.12.2026;Market;1.234,56\n02.12.2026;Kira;-12.000,00'}/></label>
    <label>Kaydedilmiş banka profili<select value={selectedProfile} onChange={event=>loadProfile(event.target.value)}><option value="">Özel eşleme</option>{savedProfiles.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    <div className="form-grid"><label>Profil adı<input value={profileName} onChange={event=>setProfileName(event.target.value)} placeholder="Örn. Ana banka CSV"/></label><label>Tutar düzeni<select value={amountConvention} onChange={event=>setAmountConvention(event.target.value as typeof amountConvention)}><option value="signed">İşaretli tutar (+ gelir / - gider)</option><option value="separate-kind">Tür sütununu kullan</option></select></label></div>
    <button className="subtle-button" type="button" onClick={saveProfile}>Profil eşlemesini kaydet</button>
    <div className="form-grid">
      <label>Ayraç<select value={delimiter} onChange={event=>setDelimiter(event.target.value as typeof delimiter)}><option value=";">Noktalı virgül (;)</option><option value=",">Virgül (,)</option><option value="\t">Sekme</option></select></label>
      <label>Tarih biçimi<select value={dateFormat} onChange={event=>setDateFormat(event.target.value as typeof dateFormat)}><option value="dd.MM.yyyy">gg.aa.yyyy</option><option value="yyyy-MM-dd">yyyy-aa-gg</option></select></label>
    </div>
    <div className="form-grid">
      <label>Tarih sütunu (0'dan)<input type="number" min="0" value={dateColumn} onChange={event=>setDateColumn(event.target.value)}/></label>
      <label>Açıklama sütunu<input type="number" min="0" value={titleColumn} onChange={event=>setTitleColumn(event.target.value)}/></label>
      <label>Tutar sütunu<input type="number" min="0" value={amountColumn} onChange={event=>setAmountColumn(event.target.value)}/></label>
      <label>Tür sütunu (isteğe bağlı)<input type="number" min="0" value={kindColumn} onChange={event=>setKindColumn(event.target.value)} placeholder="Boş bırak"/></label>
    </div>
    <div className="form-actions"><button className="subtle-button" type="button" disabled={!csv.trim()||busy} onClick={inspect}>Önizlemeyi oluştur</button><button className="primary-button" type="button" disabled={!preview||preview.readyCount===0||busy} onClick={()=>void importRows()}>{busy?'İşleniyor…':(preview?.readyCount??0)+' işlemi içe aktar'}</button></div>
    {preview&&<div className="import-preview">
      <div className="allocation-results"><article className="allocation-result"><span>Yeni</span><b>{preview.readyCount}</b></article><article className="allocation-result"><span>Yinelenen</span><b>{preview.duplicateCount}</b></article><article className="allocation-result"><span>Hatalı</span><b>{preview.invalidCount}</b></article></div>
      <div className="audit-issues">{preview.rows.slice(0,30).map(row=><article className="audit-issue" key={row.rowNumber}><div><b>#{row.rowNumber} · {row.title||'Okunamayan satır'}</b><small>{row.status==='ready'?'İçe aktarılabilir':row.reason} {row.suggestedCategoryId?' · Kategori: '+(categories.find(item=>item.id===row.suggestedCategoryId)?.name??'Önerildi'):''} {row.amountMinorUnits?' · '+(row.amountMinorUnits/100).toLocaleString('tr-TR',{minimumFractionDigits:2})+' '+row.currency:''}</small></div></article>)}</div>
      {preview.rows.length>30&&<p className="form-hint">İlk 30 satır gösteriliyor; tüm satırlar doğrulandı.</p>}
    </div>}
    {importBatches.length>0&&<div className="import-batches"><b>Geri alınabilir içe aktarmalar</b>{importBatches.slice(0,5).map(batch=><div className="unassigned-row" key={batch.id}><span>{batch.count} işlem · {new Date(batch.createdAt).toLocaleString('tr-TR')}</span><button className="secondary-button" type="button" disabled={busy} onClick={async()=>{await undoBatch(batch.id)}}>Bu grubu geri al</button></div>)}</div>}
    {message&&<p className="form-hint" role="status">{message}</p>}</div></details></section>
}