import type { ChangeEvent, RefObject } from 'react'
import type { CompoundBackup } from '../../infrastructure/backup'
import type { DataAuditReport } from '../../infrastructure/data-audit'

interface SettingsPanelProps {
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
  onApplyBackup: (mode: 'merge' | 'replace') => void
  backupMessage: string
}

export function SettingsPanel(props: SettingsPanelProps) {
  const {
    localReminderStatus, localRemindersEnabled, isNativePlatform, onToggleReminders,
    reminderDaysBefore, reminderTime, onReminderDaysBeforeChange, onReminderTimeChange,
    backupBusy, onDownloadBackup, auditBusy, auditReport, onRunAudit, backupInputRef,
    onInspectBackup, backupFileName, pendingBackup, onApplyBackup, backupMessage
  } = props

  return <>
    <div className="section-heading section-heading-top"><div><h2>Veri ve güvenlik</h2><p>Finansal kayıtların bu cihazda saklanır. Yedeklerini düzenli olarak dışarı aktar.</p></div></div>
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
      {pendingBackup && <div className="form-actions">
        <button className="subtle-button" type="button" disabled={backupBusy} onClick={() => onApplyBackup('merge')}>Mevcut verilerle birleştir</button>
        <button className="secondary-button" type="button" disabled={backupBusy} onClick={() => onApplyBackup('replace')}>Mevcut veriyi değiştir</button>
      </div>}
      {backupMessage && <p className="form-hint" role="status">{backupMessage}</p>}
      <p className="budget-note">Birleştirme aynı kayıt ID'siyle karşılaşırsa hiçbir veri yazmadan durur. Değiştirme işlemi mevcut verilerin tamamını yedektekilerle değiştirir ve ayrıca onay ister.</p>
    </section>
  </>
}
