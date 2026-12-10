import type { FinancialAccount } from './account'
import type { FinancialTransaction, TransactionKind } from './transaction'
import type { FinancialCategory } from './category'
import { buildCategoryLearningMap, matchCategoryRule, normalizeTitle, suggestCategory, type CategoryRule } from './categorization'
import { localDateNoonIso } from './date'
import { createMoney, type CurrencyCode } from './money'
import { newRecordMetadata } from './record'

export interface StatementColumnMap { date: number; title: number; amount: number; kind?: number; balance?: number }
export interface BankProfile { id: string; name: string; delimiter: ',' | ';' | '\t'; columns: StatementColumnMap; dateFormat: 'dd.MM.yyyy' | 'yyyy-MM-dd'; amountConvention: 'signed' | 'separate-kind' }
export interface ParsedStatementRow { rowNumber: number; occurredAt: string; title: string; amountMinorUnits: number; currency: CurrencyCode; kind: TransactionKind; sourceText: string; hash: string }
export interface ImportPreviewRow extends ParsedStatementRow { status: 'ready' | 'duplicate' | 'invalid'; reason: string | null; existingTransactionId?: string; suggestedCategoryId?: string; suggestionReason?: string }
export interface StatementPreview { rows: ImportPreviewRow[]; readyCount: number; duplicateCount: number; invalidCount: number }

export function parseDelimitedText(input: string, delimiter: string): string[][] {
  if (!delimiter || delimiter.length !== 1) throw new TypeError('Ayraç tek karakter olmalı.')
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let quoted = false
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i]
    if (char === '"') {
      if (quoted && input[i + 1] === '"') { cell += '"'; i += 1 } else quoted = !quoted
    } else if (!quoted && char === delimiter) { row.push(cell.trim()); cell = '' }
    else if (!quoted && (char === '\n' || char === '\r')) {
      if (char === '\r' && input[i + 1] === '\n') i += 1
      row.push(cell.trim()); cell = ''
      if (row.some(value => value !== '')) rows.push(row)
      row = []
    } else cell += char
  }
  if (quoted) throw new TypeError('CSV içinde kapanmamış tırnak bulundu.')
  row.push(cell.trim()); if (row.some(value => value !== '')) rows.push(row)
  return rows
}

export function parseBankAmount(input: string): number {
  let value = input.trim().replace(/[₺$€\s]/g, '')
  let negative = false
  if (/^\(.*\)$/.test(value)) { negative = true; value = value.slice(1, -1) }
  if (value.startsWith('-')) { negative = true; value = value.slice(1) }
  value = value.replace(/[^0-9,.-]/g, '')
  if (value.includes(',') && value.includes('.')) value = value.lastIndexOf(',') > value.lastIndexOf('.') ? value.replace(/\./g, '').replace(',', '.') : value.replace(/,/g, '')
  else if (value.includes(',')) value = value.replace(',', '.')
  else if (value.includes('.') && value.length - value.lastIndexOf('.') - 1 === 3) value = value.replace(/\./g, '')
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value)
  if (!match) throw new TypeError('Banka tutarı okunamadı: ' + input)
  const minor = BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0') || '0')
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Banka tutarı güvenli sınırı aşıyor.')
  return Number(negative ? -minor : minor)
}

export function parseBankDate(input: string, format: BankProfile['dateFormat']): string {
  let year: number, month: number, day: number
  if (format === 'dd.MM.yyyy') {
    const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(input.trim())
    if (!match) throw new TypeError('Tarih gg.aa.yyyy biçiminde değil.')
    day = Number(match[1]); month = Number(match[2]); year = Number(match[3])
  } else {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim())
    if (!match) throw new TypeError('Tarih yyyy-aa-gg biçiminde değil.')
    year = Number(match[1]); month = Number(match[2]); day = Number(match[3])
  }
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) throw new TypeError('Geçersiz takvim tarihi.')
  return `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`
}

export function importRowHash(date: string, amountMinorUnits: number, title: string, accountId: string): string {
  const source = [date, String(amountMinorUnits), normalizeTitle(title), accountId].join('|')
  let hash = 14695981039346656037n
  for (let i = 0; i < source.length; i += 1) { hash ^= BigInt(source.charCodeAt(i)); hash = BigInt.asUintN(64, hash * 1099511628211n) }
  return hash.toString(16).padStart(16, '0')
}

type MerchantCategoryTarget = { kind: 'income' | 'expense'; categoryName: string; patterns: string[] }

// Only merchants whose transaction purpose is reasonably unambiguous are auto-assigned.
const MERCHANT_CATEGORY_TARGETS: MerchantCategoryTarget[] = [
  { kind: 'expense', categoryName: 'Market', patterns: ['migros', 'm jet', 'bim', 'a101', 'sok market', 'şok market', 'carrefour', 'macrocenter'] },
  { kind: 'expense', categoryName: 'Ulaşım', patterns: ['shell', 'opet', 'petrol ofisi', 'istanbulkart', 'istanbul otopark', 'otopark'] },
  { kind: 'expense', categoryName: 'Eğlence', patterns: ['netflix', 'spotify', 'disney plus', 'youtube premium', 'google play'] },
  { kind: 'expense', categoryName: 'Yeme içme', patterns: ['getir yemek', 'yemeksepeti', 'trendyol yemek', 'starbucks', 'mcdonald', 'burger king', 'dominos'] },
  { kind: 'expense', categoryName: 'Faturalar', patterns: ['turkcell', 'vodafone', 'turk telekom', 'elektrik fatur', 'su fatur', 'dogalgaz', 'doğalgaz'] },
  { kind: 'expense', categoryName: 'Sağlık', patterns: ['eczane', 'pharmacy', 'hastane', 'klinik'] },
  { kind: 'expense', categoryName: 'Eğitim', patterns: ['kirtasiye', 'kırtasiye', 'kitapci', 'kitapçı'] },
  { kind: 'income', categoryName: 'Maaş', patterns: ['maas odemesi', 'maaş ödemesi', 'maas', 'maaş'] },
  { kind: 'income', categoryName: 'Yatırım getirisi', patterns: ['banka faiz', 'faiz getirisi', 'mevduat faizi', 'vadeli hesap faizi'] }
]

function findNamedCategory(categories: FinancialCategory[], name: string, kind: 'income' | 'expense'): FinancialCategory | undefined {
  const target = normalizeTitle(name)
  return categories.find(category => category.kind === kind && category.archivedAt === null && category.deleted_at === null && normalizeTitle(category.name) === target)
}

function normalizeMerchantText(value: string): string {
  return value.toLocaleLowerCase('tr-TR')
    .replace(/[ş]/g, 's').replace(/[ç]/g, 'c').replace(/[ğ]/g, 'g')
    .replace(/[ı]/g, 'i').replace(/[ö]/g, 'o').replace(/[ü]/g, 'u')
    .normalize('NFD').replace(/[\\u0300-\\u036f]/g, '')
    .replace(/[^a-z0-9\\s]/g, ' ').replace(/\\s+/g, ' ').trim()
}

function suggestMerchantCategory(title: string, kind: 'income' | 'expense', categories: FinancialCategory[]) {
  const normalizedTitle = normalizeMerchantText(title)
  if (!normalizedTitle) return null
  const matchedPattern = MERCHANT_CATEGORY_TARGETS
    .filter(item => item.kind === kind)
    .flatMap(item => item.patterns.map(pattern => ({ item, pattern, normalizedPattern: normalizeMerchantText(pattern) })))
    .filter(match => match.normalizedPattern.length >= 3 && normalizedTitle.includes(match.normalizedPattern))
    .sort((a, b) => b.normalizedPattern.length - a.normalizedPattern.length)[0]
  if (!matchedPattern) return null
  const category = findNamedCategory(categories, matchedPattern.item.categoryName, kind)
  return category ? { categoryId: category.id, confidence: 0.95, reason: 'Bilinen işyeri eşleşmesi: ' + matchedPattern.pattern } : null
}

export function previewStatementImport(
  input: string, profile: BankProfile, account: FinancialAccount, existing: FinancialTransaction[],
  categories: FinancialCategory[] = [], rules: CategoryRule[] = [], learningHistory: FinancialTransaction[] = []
): StatementPreview {
  const table = parseDelimitedText(input, profile.delimiter)
  if (table.length < 2) throw new TypeError('Başlık ve en az bir işlem satırı gerekli.')
  if (profile.amountConvention === 'separate-kind' && profile.columns.kind === undefined) throw new TypeError('Bu banka profili için işlem türü sütununu eşle.')
  const rows: ImportPreviewRow[] = []
  const seen = new Set<string>()
  const learningMap = buildCategoryLearningMap(learningHistory)
  table.slice(1).forEach((cells, index) => {
    const rowNumber = index + 2
    try {
      const date = parseBankDate(cells[profile.columns.date] ?? '', profile.dateFormat)
      const title = (cells[profile.columns.title] ?? '').trim()
      if (!title) throw new TypeError('İşlem açıklaması boş.')
      const rawAmount = parseBankAmount(cells[profile.columns.amount] ?? '')
      const explicitKind = profile.columns.kind === undefined ? null : (cells[profile.columns.kind] ?? '').toLocaleLowerCase('tr-TR')
      if (profile.amountConvention === 'separate-kind' && !explicitKind) throw new TypeError('İşlem türü hücresi boş.')
      let kind: TransactionKind
      if (explicitKind) {
        if (/gelir|gelen|alacak|income|credit|maaş|maas|para girisi/.test(explicitKind)) kind = 'income'
        else if (/transfer|eft|havale/.test(explicitKind)) kind = 'transfer'
        else if (/gider|harcama|alışveriş|alisveris|ödeme|odeme|borç|borc|debit|expense/.test(explicitKind)) kind = 'expense'
        else throw new TypeError('İşlem türü sütunu tanınmadı: ' + explicitKind)
      } else kind = rawAmount >= 0 ? 'income' : 'expense'
      if (kind === 'transfer') throw new TypeError('CSV transfer satırları bu içe aktarma akışında desteklenmiyor; ayrı işlem olarak gir.')
      const amountMinorUnits = Math.abs(rawAmount)
      if (!Number.isSafeInteger(amountMinorUnits) || amountMinorUnits <= 0) throw new TypeError('Tutar sıfır veya geçersiz.')
      const hash = importRowHash(date, amountMinorUnits, title, account.id)
      const context = { kind, accountId: account.id, amountMinorUnits }
      const ruleSuggestion = matchCategoryRule(title, context, rules)
      const learnedSuggestion = ruleSuggestion ? null : suggestCategory(title, context, learningMap)
      const merchantSuggestion = ruleSuggestion || learnedSuggestion ? null : suggestMerchantCategory(title, kind as 'income' | 'expense', categories)
      const suggestion = ruleSuggestion ?? learnedSuggestion ?? merchantSuggestion
      const suggestedCategoryId = suggestion && categories.some(category=>category.id===suggestion.categoryId&&category.archivedAt===null&&category.deleted_at===null) ? suggestion.categoryId : undefined
      const duplicate = existing.find(item => item.deleted_at === null && item.accountId === account.id && item.amount.currency === account.openingBalance.currency && item.amount.minorUnits === amountMinorUnits && item.kind === kind && item.occurredAt.slice(0,10) === date && normalizeTitle(item.title) === normalizeTitle(title))
      if (duplicate || seen.has(hash)) rows.push({ rowNumber, occurredAt: localDateNoonIso(date), title, amountMinorUnits, currency: account.openingBalance.currency, kind, sourceText: cells.join(profile.delimiter), hash, status:'duplicate', reason:'Bu satır mevcut veya dosya içinde yineleniyor.', existingTransactionId: duplicate?.id, ...(suggestedCategoryId?{suggestedCategoryId,suggestionReason:suggestion?.reason}:{}) })
      else { seen.add(hash); rows.push({ rowNumber, occurredAt: localDateNoonIso(date), title, amountMinorUnits, currency: account.openingBalance.currency, kind, sourceText: cells.join(profile.delimiter), hash, status:'ready', reason:null, ...(suggestedCategoryId?{suggestedCategoryId,suggestionReason:suggestion?.reason}:{}) }) }
    } catch (error) {
      rows.push({ rowNumber, occurredAt:'', title:cells[profile.columns.title] ?? '', amountMinorUnits:0, currency:account.openingBalance.currency, kind:'expense', sourceText:cells.join(profile.delimiter), hash:'invalid-'+rowNumber, status:'invalid', reason:error instanceof Error ? error.message : 'Satır okunamadı.' })
    }
  })
  return { rows, readyCount:rows.filter(row=>row.status==='ready').length, duplicateCount:rows.filter(row=>row.status==='duplicate').length, invalidCount:rows.filter(row=>row.status==='invalid').length }
}

export function buildImportedTransactions(preview: StatementPreview, account: FinancialAccount, batchId: string, now = new Date()): FinancialTransaction[] {
  if (!batchId.trim()) throw new TypeError('İçe aktarma grubu kimliği gerekli.')
  return preview.rows.filter(row=>row.status==='ready').map(row=>({
    ...newRecordMetadata(now), kind:row.kind, amount:createMoney(row.amountMinorUnits, row.currency), title:row.title,
    categoryId:row.suggestedCategoryId??null, accountId:account.id, destinationAccountId:null, occurredAt:row.occurredAt, note:row.suggestionReason?'Ekstre içe aktarma · '+row.suggestionReason:'Ekstre içe aktarma',
    importBatchId:batchId, importHash:row.hash
  }))
}
