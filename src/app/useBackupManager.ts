import { useRef, useState, type ChangeEvent } from 'react'
import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { buildBackupPaymentMigrationPreview, createCompoundBackup, restoreCompoundBackup, validateCompoundBackup, type CompoundBackup } from '../infrastructure/backup'
import type { PaymentCommitmentMigrationReport } from '../domain/payment-commitment-migration'
import { auditLocalData, type DataAuditReport } from '../infrastructure/data-audit'
import { localDateString } from '../domain/date'

export function useBackupManager(reload: () => Promise<void>) {
  const [backupBusy, setBackupBusy] = useState(false)
  const [auditBusy, setAuditBusy] = useState(false)
  const [auditReport, setAuditReport] = useState<DataAuditReport | null>(null)
  const [backupMessage, setBackupMessage] = useState('')
  const [pendingBackup, setPendingBackup] = useState<CompoundBackup | null>(null)
  const [paymentMigrationPreview, setPaymentMigrationPreview] = useState<PaymentCommitmentMigrationReport | null>(null)
  const [backupFileName, setBackupFileName] = useState('')
  const backupInputRef = useRef<HTMLInputElement>(null)

  async function runDataAudit() {
    setAuditBusy(true)
    try {
      setAuditReport(await auditLocalData())
    } catch (cause) {
      setBackupMessage(cause instanceof Error ? cause.message : 'Veri denetimi tamamlanamadı.')
    } finally {
      setAuditBusy(false)
    }
  }

  async function downloadBackup() {
    setBackupBusy(true)
    setBackupMessage('')
    try {
      const backup = await createCompoundBackup()
      const fileName = 'compound-yedek-' + localDateString() + '.json'
      const json = JSON.stringify(backup, null, 2)
      if (Capacitor.isNativePlatform()) {
        const bytes = new TextEncoder().encode(json)
        let binary = ''
        for (let offset = 0; offset < bytes.length; offset += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
        }
        await Filesystem.writeFile({
          path: fileName,
          data: btoa(binary),
          directory: Directory.Cache,
        })
        const { uri } = await Filesystem.getUri({ path: fileName, directory: Directory.Cache })
        await Share.share({
          title: 'COMPOUND yedeği',
          text: 'JSON yedeğini Dosyalar uygulamasına veya güvenli bir konuma kaydet.',
          files: [uri],
          dialogTitle: 'COMPOUND yedeğini kaydet',
        })
        setBackupMessage('Android paylaşım ekranı açıldı. Dosyalar veya Drive seçerek JSON yedeğini kaydedebilirsin.')
      } else {
        const file = new File([json], fileName, { type: 'application/json' })
        if (typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: 'COMPOUND yedeği',
            text: 'Yedek dosyasını Dosyalar uygulamasına veya güvenli bir konuma kaydet.'
          })
          setBackupMessage('Paylaşım ekranı açıldı. Dosyalar veya Drive seçerek JSON yedeğini kaydedebilirsin.')
        } else {
          const blob = new Blob([json], { type: 'application/json' })
          const url = URL.createObjectURL(blob)
          const link = document.createElement('a')
          link.href = url
          link.download = fileName
          link.style.display = 'none'
          document.body.appendChild(link)
          link.click()
          link.remove()
          window.setTimeout(() => URL.revokeObjectURL(url), 3000)
          setBackupMessage('İndirme başlatıldı. Dosyayı tarayıcının İndirilenler bölümünde bulabilirsin.')
        }
      }
    } catch (cause) {
      if (cause instanceof Error && cause.name === 'AbortError') {
        setBackupMessage('Paylaşım iptal edildi; yedek verilerin değiştirilmedi.')
      } else {
        setBackupMessage(cause instanceof Error ? cause.message : 'Yedek oluşturulamadı.')
      }
    } finally { setBackupBusy(false) }
  }

  async function inspectBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    setPendingBackup(null)
    setPaymentMigrationPreview(null)
    setBackupFileName('')
    setBackupMessage('')
    if (!file) return
    setBackupBusy(true)
    try {
      const parsed: unknown = JSON.parse(await file.text())
      const validated = validateCompoundBackup(parsed)
      const throughDate = new Date()
      throughDate.setDate(throughDate.getDate() + 90)
      const migrationPreview = buildBackupPaymentMigrationPreview(validated, localDateString(), localDateString(throughDate))
      setPaymentMigrationPreview(migrationPreview)
      setPendingBackup(validated)
      setBackupFileName(file.name)
      const count = Object.values(validated.data).reduce((sum, rows) => sum + rows.length, 0)
      setBackupMessage('Yedek doğrulandı · ' + count + ' kayıt · ' + new Date(validated.exportedAt).toLocaleString('tr-TR'))
    } catch (cause) {
      setBackupMessage(cause instanceof Error ? cause.message : 'Yedek dosyası okunamadı.')
    } finally {
      setBackupBusy(false)
      event.target.value = ''
    }
  }

  async function applyBackup(mode: 'merge' | 'replace') {
    if (!pendingBackup) return
    if (mode === 'replace' && !window.confirm('Mevcut tüm yerel finans verilerin silinip yedekteki verilerle değiştirilecek. Bu işlem geri alınamaz. Devam etmek istiyor musun?')) return
    setBackupBusy(true)
    setBackupMessage('')
    try {
      const result = await restoreCompoundBackup(pendingBackup, mode)
      setPendingBackup(null)
      setPaymentMigrationPreview(null)
      setBackupFileName('')
      setBackupMessage(result.imported + ' kayıt başarıyla geri yüklendi.')
      await reload()
    } catch (cause) {
      setBackupMessage(cause instanceof Error ? cause.message : 'Yedek geri yüklenemedi.')
    } finally { setBackupBusy(false) }
  }
  return {
    backupBusy, auditBusy, auditReport, backupMessage, pendingBackup, paymentMigrationPreview, backupFileName, backupInputRef,
    runDataAudit, downloadBackup, inspectBackup, applyBackup
  }
}
