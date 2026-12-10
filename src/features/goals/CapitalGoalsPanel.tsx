import type { FormEvent } from 'react'
import { Pencil, Plus, Target, Trash2, X } from 'lucide-react'
import type { FinancialAccount } from '../../domain/account'
import { calculateAccountBalance } from '../../domain/account'
import type { CapitalGoal, CapitalGoalKind } from '../../domain/capital-goal'
import { calculateCapitalGoalHistory, calculateCapitalGoalProgress, calculateRequiredMonthlyContribution } from '../../domain/capital-goal'
import type { FinancialTransaction } from '../../domain/transaction'
import { createMoney, formatMoney } from '../../domain/money'

interface CapitalGoalsPanelProps {
  goals: CapitalGoal[]
  accounts: FinancialAccount[]
  transactions: FinancialTransaction[]
  showForm: boolean
  editingGoalId: string | null
  name: string
  kind: CapitalGoalKind
  target: string
  accountId: string
  targetDate: string
  onStartCreate: () => void
  onCloseForm: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onNameChange: (value: string) => void
  onKindChange: (value: CapitalGoalKind) => void
  onTargetChange: (value: string) => void
  onAccountChange: (value: string) => void
  onTargetDateChange: (value: string) => void
  onEdit: (goal: CapitalGoal) => void
  onDelete: (id: string) => void
  onCreateRecurring: (goal: CapitalGoal, monthlyMinorUnits: number, account: FinancialAccount) => void
}

export function CapitalGoalsPanel(props: CapitalGoalsPanelProps) {
  const {
    goals, accounts, transactions, showForm, editingGoalId, name, kind, target, accountId, targetDate,
    onStartCreate, onCloseForm, onSubmit, onNameChange, onKindChange, onTargetChange,
    onAccountChange, onTargetDateChange, onEdit, onDelete, onCreateRecurring
  } = props

  return <>
    <div className="section-heading section-heading-top"><div><h2>Sermaye havuzların</h2><p>Acil durum güvenliği ve uzun vadeli yatırım sermayesini ayrı takip et.</p></div><button className="primary-button" onClick={onStartCreate}><Plus size={16}/> Hedef oluştur</button></div>
    <div className="budget-note">Bir hedefe bağladığın hesabı o havuz için ayrı tut. Hedefin mevcut tutarı, o hesabın gerçek bakiyesinden hesaplanır; aynı hesap iki hedefte sayılmaz.</div>
    {showForm && <form className="entry-form goal-form" onSubmit={onSubmit}>
      <div className="form-heading"><div><h3>{editingGoalId ? 'Hedefi düzenle' : 'Yeni sermaye hedefi'}</h3><p>Hedefi özel bir hesaba bağla; bakiye işlemlerden otomatik güncellensin.</p></div><button type="button" className="icon-button" onClick={onCloseForm} aria-label="Formu kapat"><X size={16}/></button></div>
      <label>Hedef adı<input value={name} onChange={event=>onNameChange(event.target.value)} placeholder="Örn. 6 aylık acil durum fonu" required maxLength={60}/></label>
      <div className="form-grid">
        <label>Hedef türü<select value={kind} onChange={event=>onKindChange(event.target.value as CapitalGoalKind)}><option value="emergency">Acil durum rezervi</option><option value="investment">Yatırım sermayesi</option></select></label>
        <label>Bağlı hesap<select value={accountId} onChange={event=>onAccountChange(event.target.value)} required><option value="">Hesap seç</option>{accounts.filter(item=>item.archivedAt==null && item.type!=='credit' && !goals.some(goal=>goal.accountId===item.id && goal.id!==editingGoalId)).map(item=><option key={item.id} value={item.id}>{item.name} · {item.openingBalance.currency}</option>)}</select></label>
      </div>
      <div className="form-grid">
        <label>Hedef tutar<input value={target} onChange={event=>onTargetChange(event.target.value)} placeholder="Örn. 100000" inputMode="decimal" required/></label>
        <label>Hedef tarihi (isteğe bağlı)<input type="date" value={targetDate} onChange={event=>onTargetDateChange(event.target.value)}/></label>
      </div>
      <button className="primary-button" type="submit">Hedefi kaydet</button>
    </form>}
    {goals.length ? <div className="capital-goal-list">{goals.map(goal=>{
      const account=accounts.find(item=>item.id===goal.accountId)
      const progress=account?calculateCapitalGoalProgress(goal,account,calculateAccountBalance(account,transactions)):{currentMinorUnits:0,remainingMinorUnits:goal.target.minorUnits,progressPercent:0}
      const pace=calculateRequiredMonthlyContribution(goal,progress.currentMinorUnits)
      const history=account?calculateCapitalGoalHistory(goal,account,transactions).slice(-6):[]
      const historyMax=Math.max(1,...history.map(point=>point.balanceMinorUnits))
      const contributed=history.reduce((sum,point)=>sum+point.contributionsMinorUnits,0)
      const withdrawn=history.reduce((sum,point)=>sum+point.withdrawalsMinorUnits,0)
      const lastPoint=history[history.length-1]
      return <article className="capital-goal-card" key={goal.id}>
        <div className="capital-goal-top"><div><span className="goal-kind-label">{goal.kind==='emergency'?'ACİL DURUM REZERVİ':'YATIRIM SERMAYESİ'}</span><h3>{goal.name}</h3><small>{account?.name??'Bağlı hesap bulunamadı'} · {goal.targetDate?new Intl.DateTimeFormat('tr-TR',{dateStyle:'medium'}).format(new Date(goal.targetDate+'T12:00:00')):'Hedef tarihi yok'}</small></div><div className="goal-actions"><button className="delete-button" onClick={()=>onEdit(goal)} aria-label="Hedefi düzenle"><Pencil size={14}/></button><button className="delete-button" onClick={()=>onDelete(goal.id)} aria-label="Hedefi sil"><Trash2 size={14}/></button></div></div>
        <div className="capital-goal-values"><strong>{formatMoney(createMoney(progress.currentMinorUnits,goal.target.currency))}</strong><span> / {formatMoney(goal.target)}</span></div>
        <div className="budget-track"><span style={{width:progress.progressPercent+'%'}}/></div>
        <div className="capital-goal-bottom"><span>%{progress.progressPercent.toFixed(1).replace('.',',')} tamamlandı</span><b>{progress.remainingMinorUnits===0?'Hedef tamamlandı':formatMoney(createMoney(progress.remainingMinorUnits,goal.target.currency))+' kaldı'}</b></div>
        <div className="goal-history-block">
          <div className="goal-history-heading"><b>Son 6 ay</b><span>Hesap hareketlerinden</span></div>
          <div className="goal-history-chart">{history.map(point=><div className="goal-history-column" key={point.month}><div className="goal-history-bar-wrap"><span className="goal-history-bar" style={{height:Math.max(5,point.balanceMinorUnits/historyMax*100)+'%'}} /></div><small>{new Intl.DateTimeFormat('tr-TR',{month:'short'}).format(new Date(point.month+'-01T12:00:00')).replace('.','')}</small></div>)}</div>
          <div className="goal-history-totals"><span><i className="history-in-dot"/> Eklenen <b>{formatMoney(createMoney(contributed,goal.target.currency))}</b></span><span><i className="history-out-dot"/> Çekilen <b>{formatMoney(createMoney(withdrawn,goal.target.currency))}</b></span></div>
          {lastPoint&&<div className="goal-history-last">Son ay net değişim: <b className={lastPoint.netChangeMinorUnits>=0?'positive-text':'negative-text'}>{lastPoint.netChangeMinorUnits>0?'+':''}{formatMoney(createMoney(lastPoint.netChangeMinorUnits,goal.target.currency))}</b></div>}
        </div>
        <div className="goal-monthly-pace">{progress.remainingMinorUnits===0?'Hedefe ulaşıldı':pace?'Hedef tarihine yetişmek için ayda '+formatMoney(createMoney(pace.minorUnits,goal.target.currency))+' ayır.':goal.targetDate?'Hedef tarihi geçmiş. Yeni tarih belirle.':'Hedef tarihi eklersen gerekli aylık katkıyı hesaplarım.'}</div>
        {pace&&pace.minorUnits>0&&account&&<button type="button" className="subtle-button goal-recurring-action" onClick={()=>onCreateRecurring(goal,pace.minorUnits,account)}>Aylık katkı transfer şablonu oluştur</button>}
      </article>
    })}</div> : <div className="empty-state"><div className="empty-icon"><Target size={21}/></div><b>Henüz sermaye hedefin yok</b><span>Acil durum fonu veya yatırım sermayesi için ilk hedefini oluştur.</span></div>}
  </>
}
