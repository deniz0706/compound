const DEFAULT_TIME_ZONE = 'Europe/Istanbul'

function dateParts(date: Date, timeZone: string): { year: string; month: string; day: string } {
  if (!Number.isFinite(date.getTime())) throw new TypeError('Geçersiz tarih.')
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return { year: values.year, month: values.month, day: values.day }
}

/** Takvim gününü belirtilen saat diliminde YYYY-MM-DD olarak döndürür. */
export function localDateString(date = new Date(), timeZone = DEFAULT_TIME_ZONE): string {
  const parts = dateParts(date, timeZone)
  return parts.year + '-' + parts.month + '-' + parts.day
}

/** Takvim ayını belirtilen saat diliminde YYYY-MM olarak döndürür. */
export function localMonthKey(date = new Date(), timeZone = DEFAULT_TIME_ZONE): string {
  const parts = dateParts(date, timeZone)
  return parts.year + '-' + parts.month
}

/** Date input için saat dilimi kaydırılmamış yerel tarih-saat değeri. */
export function localDateTimeString(date = new Date(), timeZone = DEFAULT_TIME_ZONE): string {
  if (!Number.isFinite(date.getTime())) throw new TypeError('Geçersiz tarih.')
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return values.year + '-' + values.month + '-' + values.day + 'T' + values.hour + ':' + values.minute
}

/** YYYY-MM-DD takvim gününü Europe/Istanbul saatinde öğlen anına dönüştürür. */
export function localDateNoonIso(value: string, timeZone = DEFAULT_TIME_ZONE): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) throw new TypeError('Tarih YYYY-MM-DD biçiminde olmalı.')
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3])
  const check = new Date(Date.UTC(year, month - 1, day, 12))
  if (check.getUTCFullYear() !== year || check.getUTCMonth() + 1 !== month || check.getUTCDate() !== day) throw new TypeError('Geçersiz takvim tarihi.')
  const offsetText = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' })
    .formatToParts(check).find(part => part.type === 'timeZoneName')?.value ?? 'GMT'
  const offset = /^GMT(?:([+-])(\d{1,2})(?::?(\d{2}))?)?$/.exec(offsetText)
  if (!offset) throw new TypeError('Saat dilimi farkı çözümlenemedi.')
  const sign = offset[1] === '-' ? -1 : 1
  const minutes = sign * ((Number(offset[2] ?? 0) * 60) + Number(offset[3] ?? 0))
  return new Date(Date.UTC(year, month - 1, day, 12) - minutes * 60_000).toISOString()
}
