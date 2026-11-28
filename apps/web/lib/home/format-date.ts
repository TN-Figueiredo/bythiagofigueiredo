const TZ = 'America/Sao_Paulo'

/**
 * Data da home com ano, no fuso do dono: "10 dez. 2024" / "Dec 10, 2024".
 * Data inválida ou vazia devolve '' (o chamador não renderiza a data).
 */
export function formatHomeDate(iso: string, locale: 'en' | 'pt-BR'): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const parts = new Intl.DateTimeFormat(locale, {
    timeZone: TZ,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).formatToParts(d)
  const get = (t: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === t)?.value ?? ''
  const day = get('day')
  const year = get('year')
  const month = get('month')
  if (locale === 'en') return `${month} ${day}, ${year}`
  const m = month.endsWith('.') ? month : `${month}.`
  return `${day} ${m} ${year}`
}
