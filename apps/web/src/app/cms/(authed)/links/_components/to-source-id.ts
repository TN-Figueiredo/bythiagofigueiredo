import type { SourceId } from '@tn-figueiredo/links-admin'

// O banco não tem `qr`: "QR / impresso" é gravado como `print`.
export const PRINT_LABEL = 'QR / impresso'

/** Texto da origem gravada no banco, para o detalhe e o selo da edição. */
export function sourceText(s: string): string {
  return s === 'print' ? PRINT_LABEL : s
}

export function toSourceId(s: string): SourceId {
  if (s === 'print') return 'qr'
  const valid: SourceId[] = ['newsletter', 'social', 'blog', 'qr', 'campaign', 'manual']
  return valid.includes(s as SourceId) ? (s as SourceId) : 'manual'
}
