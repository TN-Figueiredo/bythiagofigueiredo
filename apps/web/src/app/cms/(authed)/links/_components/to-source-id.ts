import type { SourceId } from '@tn-figueiredo/links-admin'

// O banco não tem `qr`: "QR / impresso" é gravado como `print`.
export function toSourceId(s: string): SourceId {
  if (s === 'print') return 'qr'
  const valid: SourceId[] = ['newsletter', 'social', 'blog', 'qr', 'campaign', 'manual']
  return valid.includes(s as SourceId) ? (s as SourceId) : 'manual'
}
