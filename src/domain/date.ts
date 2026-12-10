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
