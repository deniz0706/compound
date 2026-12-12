import { useEffect, useState, type ChangeEvent, type FormEventHandler, type RefObject } from 'react'
import type { FinancialCategory, CategoryKind } from '../../domain/category'
import { CategoryManager } from '../categories/CategoryManager'
import type { CompoundBackup } from '../../infrastructure/backup'
import type { DataAuditReport } from '../../infrastructure/data-audit'
import type { PaymentCommitmentMigrationReport } from '../../domain/payment-commitment-migration'
import { formatMoney } from '../../domain/money'
import { IndexedDbSyncOutboxRepository } from '../../infrastructure/sync/indexeddb-sync-outbox'
import type { SyncConflictEntry, SyncOutboxEntry } from '../../infrastructure/sync/sync-storage'

interface SettingsPanelProps {
  categories: FinancialCategory[]
  showCategoryForm: boolean
  editingCategoryId: string | null
  onToggleCategoryForm: () => void
  categoryName: string
  onCategoryNameChange: (value: string) => void
  categoryKind: CategoryKind
  onCategoryKindChange: (value: CategoryKind) => void
  categoryParentId: string
  onCategoryParentChange: (value: string) => void
  categoryColor: string
  onCategoryColorChange: (value: string) => void
  categoryIcon: string
  onCategoryIconChange: (value: string) => void
  onSubmitCategory: FormEventHandler<HTMLFormElement>
  onEditCategory: (category: FinancialCategory) => void
  onMergeCategory: (id: string) => void
  onArchiveCategory: (id: string) => void
  localReminderStatus: string
  localRemindersEnabled: boolean
  isNativePlatform: boolean
  onToggleReminders: () => void
  reminderDaysBefore: 0 | 1 | 3 | 7
  reminderTime: string
  onReminderDaysBeforeChange: (value: 0 | 1 | 3 | 7) => void
  onReminderTimeChange: (value: string) => void
  backupBusy: boolean
  onDownloadBackup: () => void
  auditBusy: boolean
  auditReport: DataAuditReport | null
  onRunAudit: () => void
  backupInputRef: RefObject<HTMLInputElement | null>
  onInspectBackup: (event: ChangeEvent<HTMLInputElement>) => void
  backupFileName: string
  pendingBackup: CompoundBackup | null
  paymentMigrationPreview: PaymentCommitmentMigrationReport | null
  onApplyBackup: (mode: 'merge' | 'replace') => void
  backupMessage: string
}

const syncOutbox = new IndexedDbSyncOutboxRepository()

export function SettingsPanel(props: SettingsPanelProps) {
  const [syncSnapshot, setSyncSnapshot] = useState<{ pending: SyncOutboxEntry[]; conflicts: SyncConflictEntry[]; error: string | null }>({ pending: [], conflicts: [], error: null })

  useEffect(() => {
    let active = true
    const refresh = async () => {
      try {
        const [pending, conflicts] = await Promise.all([syncOutbox.listPending(), syncOutbox.listConflicts()])
        if (active) setSyncSnapshot({ pending, conflicts, error: null })
      } catch (error) {
        if (active) setSyncSnapshot(current => ({ ...current, error: error instanceof Error ? error.message : 'Yerel senkronizasyon kuyruğu okunamadı.' }))
      }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 15000)
    window.addEventListener('focus', refresh)
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [])
  const {
    localReminderStatus, localRemindersEnabled, isNativePlatform, onToggleReminders,
    reminderDaysBefore, reminderTime, onReminderDaysBeforeChange, onReminderTimeChange,
    backupBusy, onDownloadBackup, auditBusy, auditReport, onRunAudit, backupInputRef,
    onInspectBackup, backupFileName, pendingBackup, paymentMigrationPreview, onApplyBackup, backupMessage,
    categories, showCategoryForm, editingCategoryId, onToggleCategoryForm,
    categoryName, onCategoryNameChange, categoryKind, onCategoryKindChange,
    categoryParentId, onCategoryParentChange, categoryColor, onCategoryColorChange,
    categoryIcon, onCategoryIconChange, onSubmitCategory, onEditCategory, onMergeCategory, onArchiveCategory
  } = props

  return <>
    <div className="section-heading section-heading-top"><div><h2>Veri ve güvenlik</h2><p>Finansal kayıtların bu cihazda saklanır. Yedeklerini düzenli olarak dışarı aktar.</p></div></div>
    <section className="panel-card settings-card">
      <div className="panel-title"><div><h2>Kategoriler</h2><p>Gelir ve gider sınıflandırmalarını buradan yönet.</p></div></div>
      <CategoryManager
        categories={categories}
        showForm={showCategoryForm}
        editingCategoryId={editingCategoryId}
        onToggleForm={onToggleCategoryForm}
        name={categoryName}
        onNameChange={onCategoryNameChange}
        kind={categoryKind}
        onKindChange={onCategoryKindChange}
        parentId={categoryParentId}
        onParentChange={onCategoryParentChange}
        color={categoryColor}
        onColorChange={onCategoryColorChange}
        icon={categoryIcon}
        onIconChange={onCategoryIconChange}
        onSubmit={onSubmitCategory}
        onEdit={onEditCategory}
        onMerge={onMergeCategory}
        onArchive={onArchiveCategory}
      />
    </section>
    <section className="panel-card settings-card notification-settings">
      <div className="settings-card-heading">
        <div><span className="settings-kicker">BİLDİRİM TERCİHLERİ</span><h2>Hatırlatmalar</h2><p>Ödemelerini ve önemli finansal kontrollerini zamanında hatırla.</p></div>
        <span className="settings-status">Cihazında çalışır</span>
      </div>
      <p className="settings-description">{localReminderStatus}. Android'de bildirim izni yalnızca sen etkinleştirdiğinde istenir. PWA'da bildirim yerine uygulama içi hatırlatma bandı gösterilir.</p>
      <div className="settings-reminder-grid">
        <label className="settings-field"><span>Ödeme hatırlatması</span><select value={reminderDaysBefore} onChange={event => onReminderDaysBeforeChange(Number(event.target.value) as 0 | 1 | 3 | 7)}><option value={0}>Ödeme günü</option><option value={1}>1 gün önce</option><option value={3}>3 gün önce</option><option value={7}>7 gün önce</option></select></label>
        <label className="settings-field"><span>Hatırlatma saati</span><input type="time" value={reminderTime} onChange={event => onReminderTimeChange(event.target.value)} /></label>
      </div>
      <div className="settings-card-footer">
        {isNativePlatform ? <button type="button" className="primary-button" onClick={onToggleReminders}>{localRemindersEnabled ? 'Bildirimleri kapat' : 'Android bildirimlerini etkinleştir'}</button> : <span className="settings-platform-note">PWA · Uygulama içi hatırlatma bandı</span>}
      </div>
    </section>
    <section className="panel-card settings-card sync-status-card">
      <div className="panel-title"><div><h2>Senkronizasyon durumu</h2><p>Bu cihazdaki kalıcı gönderim kuyruğu ve çakışmalar.</p></div><span className="settings-status">Yerel kuyruk</span></div>
      <div className="allocation-results">
        <article className="allocation-result"><span>Bekleyen değişiklik</span><b>{syncSnapshot.pending.length}</b><small>Gönderim kuyruğunda</small></article>
        <article className="allocation-result"><span>Çakışma</span><b>{syncSnapshot.conflicts.length}</b><small>İnceleme gerektiriyor</small></article>
      </div>
      {syncSnapshot.error && <p className="budget-note" role="alert">Kuyruk durumu okunamadı: {syncSnapshot.error}</p>}
      {syncSnapshot.conflicts.length > 0 && <div className="audit-issues">{syncSnapshot.conflicts.slice(0, 5).map(conflict => <article className="audit-issue" key={conflict.conflictId}><div><b>{conflict.recordType} · {conflict.recordId}</b><small>Çakışma: {new Date(conflict.detectedAt).toLocaleString('tr-TR')}</small></div></article>)}</div>}
      {syncSnapshot.pending.some(item => item.lastError) && <div className="audit-issues">{syncSnapshot.pending.filter(item => item.lastError).slice(0, 3).map(item => <article className="audit-issue" key={item.operationId}><div><b>{item.recordType} · {item.recordId}</b><small>{item.lastError}</small></div></article>)}</div>}
      <p className="budget-note">Veriler cihazında kalıcı olarak sıraya alınır. Bulut hesabı ve gönderim servisi henüz etkinleştirilmediğinden bu sayaç, değişikliklerin başka cihazlara gönderildiği anlamına gelmez.</p>
    </section>
    <section className="panel-card settings-card">
      <div className="panel-title"><div><h2>Yerel veri yedeği</h2><p>Hesaplar, işlemler, bütçeler, hedefler, kur kayıtları ve arşivlenmiş kayıtlar dahil.</p></div></div>
      <p className="budget-note">Yedek dosyası tüm finansal verilerini içerir. Android tablette paylaşım ekranından Dosyalar veya Drive seçerek kaydedebilirsin. Dosyayı herkese açık alanlarda paylaşma; COMPOUND yedeği kendiliğinden buluta göndermez.</p>
      <button className="primary-button" type="button" disabled={backupBusy} onClick={onDownloadBackup}>{backupBusy ? 'İşleniyor…' : 'Yedek oluştur / kaydet'}</button>
    </section>
    <section className="panel-card settings-card">
      <div className="panel-title"><div><h2>Veri bütünlüğü denetimi</h2><p>Hesap, işlem, kategori, ödeme, hedef ve kur bağlantılarını salt okunur biçimde kontrol et.</p></div></div>
      <p className="budget-note">Denetim hiçbir kaydı değiştirmez veya silmez. Bulduğu sorunları listeler; düzeltme işlemleri daha sonra açık onayınla yapılır.</p>
      <button className="subtle-button" type="button" disabled={auditBusy} onClick={onRunAudit}>{auditBusy ? 'Veriler kontrol ediliyor…' : 'Veri bütünlüğünü denetle'}</button>
      {auditReport && <>
        <div className="allocation-results">
          <article className="allocation-result"><span>Kontrol edilen kayıt</span><b>{auditReport.recordsChecked}</b><small>{new Date(auditReport.checkedAt).toLocaleString('tr-TR')}</small></article>
          <article className="allocation-result"><span>Hata</span><b>{auditReport.errors}</b><small>Giderilmesi gereken tutarsızlık</small></article>
          <article className="allocation-result"><span>Uyarı</span><b>{auditReport.warnings}</b><small>İncelenmesi önerilen kayıt</small></article>
        </div>
        {auditReport.issues.length === 0
          ? <p className="form-hint" role="status">Sorun bulunamadı. Yerel kayıtlar kontrol edilen kurallarla tutarlı görünüyor.</p>
          : <div className="audit-issues">{auditReport.issues.map((issue, index) => <article className="audit-issue" key={issue.code + ':' + issue.recordId + ':' + index}>
            <div><b>{issue.severity === 'error' ? 'Hata' : 'Uyarı'} · {issue.message}</b><small>{issue.store}{issue.recordId ? ' · ' + issue.recordId : ''}</small></div>
          </article>)}</div>}
      </>}
    </section>
    <section className="panel-card settings-card">
      <div className="panel-title"><div><h2>Yedekten geri yükle</h2><p>Önce dosya doğrulanır; veriler doğrulama tamamlanmadan değiştirilmez.</p></div></div>
      <input ref={backupInputRef} type="file" accept="application/json,.json" hidden onChange={onInspectBackup} />
      <button className="subtle-button" type="button" disabled={backupBusy} onClick={() => backupInputRef.current?.click()}>{backupBusy ? 'Dosya kontrol ediliyor…' : 'Yedek dosyası seç'}</button>
      {backupFileName && <p className="form-hint">Seçilen dosya: {backupFileName}</p>}
      {pendingBackup && <div className="allocation-results">
        <article className="allocation-result"><span>Yedek kayıt sayısı</span><b>{Object.values(pendingBackup.data).reduce((sum, rows) => sum + rows.length, 0)}</b><small>{new Date(pendingBackup.exportedAt).toLocaleString('tr-TR')}</small></article>
        <article className="allocation-result"><span>Dosya sürümü</span><b>{pendingBackup.formatVersion}</b><small>Veri tabanı şeması {pendingBackup.databaseVersion}</small></article>
      </div>}
      {pendingBackup && paymentMigrationPreview && <details className="advanced-planning-section payment-migration-preview">
        <summary>Ödeme kayıtlarının birleştirme önizlemesi · salt okunur</summary>
        <p className="budget-note">Bu rapor seçilen yedekteki ödeme kaynaklarını önümüzdeki 90 gün için inceler. Hiçbir kayıt değiştirilmez ve bu aşamada otomatik taşıma yapılmaz.</p>
        <div className="allocation-results">
          <article className="allocation-result"><span>Güvenli aday</span><b>{paymentMigrationPreview.summary.safe}</b><small>Kimliği ve bağlantıları tutarlı</small></article>
          <article className="allocation-result"><span>İnceleme gerekli</span><b>{paymentMigrationPreview.summary.review}</b><small>Otomatik taşınmayacak</small></article>
          <article className="allocation-result"><span>Mevcut / yinelenen</span><b>{paymentMigrationPreview.summary.excluded}</b><small>Yeni kayıt oluşturulmayacak</small></article>
        </div>
        {paymentMigrationPreview.duplicateSourceKeys.length > 0 && <p className="budget-note" role="alert">Yinelenen kaynak kimliği: {paymentMigrationPreview.duplicateSourceKeys.length}</p>}
        {paymentMigrationPreview.missingAccountReferences.length > 0 && <p className="budget-note" role="alert">Eksik veya para birimi uyuşmayan hesap bağlantısı: {paymentMigrationPreview.missingAccountReferences.length}</p>}
        {paymentMigrationPreview.missingTransactionReferences.length > 0 && <p className="budget-note" role="alert">Eksik veya geçersiz işlem bağlantısı: {paymentMigrationPreview.missingTransactionReferences.length}</p>}
        {paymentMigrationPreview.sharedTransferReferences.length > 0 && <p className="budget-note" role="alert">Birden fazla ödeme kaydında kullanılan transfer: {paymentMigrationPreview.sharedTransferReferences.length}</p>}
        {paymentMigrationPreview.overallocatedTransferReferences.length > 0 && <p className="budget-note" role="alert">Gerçek hareket tutarını aşan mutabakat: {paymentMigrationPreview.overallocatedTransferReferences.length}</p>}
        {paymentMigrationPreview.candidates.length === 0
          ? <p className="form-hint">Bu tarih aralığında yeni ödeme taahhüdü adayı bulunmadı.</p>
          : <div className="audit-issues">{paymentMigrationPreview.candidates.slice(0, 12).map((candidate, index) => <article className="audit-issue" key={candidate.sourceKey + ':' + index}>
            <div>
              <b>{candidate.decision === 'safe' ? 'Güvenli aday' : candidate.decision === 'review' ? 'İnceleme gerekli' : 'Zaten mevcut'} · {candidate.title}</b>
              <small>{candidate.dueOn} · {formatMoney({ minorUnits: candidate.amountMinorUnits, currency: candidate.currency })} · {candidate.origin.kind}</small>
              {candidate.reasons.length > 0 && <small>{candidate.reasons.join(' ')}</small>}
            </div>
          </article>)}</div>}
        {paymentMigrationPreview.candidates.length > 12 && <p className="form-hint">İlk 12 aday gösteriliyor; toplam {paymentMigrationPreview.candidates.length} aday bulundu.</p>}
      </details>}
      {pendingBackup && <div className="form-actions">
        <button className="subtle-button" type="button" disabled={backupBusy} onClick={() => onApplyBackup('merge')}>Mevcut verilerle birleştir</button>
        <button className="secondary-button" type="button" disabled={backupBusy} onClick={() => onApplyBackup('replace')}>Mevcut veriyi değiştir</button>
      </div>}
      {backupMessage && <p className="form-hint" role="status">{backupMessage}</p>}
      <p className="budget-note">Birleştirme aynı kayıt ID'siyle karşılaşırsa hiçbir veri yazmadan durur. Değiştirme işlemi mevcut verilerin tamamını yedektekilerle değiştirir ve ayrıca onay ister.</p>
    </section>
  </>
}
