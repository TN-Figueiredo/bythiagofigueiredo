const CODIGO = 'dQw4w9WgXcQ'

/** Casos de utm_content comuns à regra do TypeScript e à do banco (20261225000001). */
export const CODIGOS_PRESERVADOS: ReadonlyArray<readonly [entrada: string, saida: string]> = [
  ['dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
  ['-Qw4w9WgXcQ', '-Qw4w9WgXcQ'],
  ['dQw4w9WgXc-', 'dQw4w9WgXc-'],
  ['dQw4--WgXcQ', 'dQw4--WgXcQ'],
  ['_Qw4w9WgXc_', '_Qw4w9WgXc_'],
  ['Summer_Sale', 'Summer_Sale'],
  ['  dQw4w9WgXcQ ', 'dQw4w9WgXcQ'],
  ['\t\ndQw4w9WgXcQ\r\n', 'dQw4w9WgXcQ'],
  ['\u00a0dQw4w9WgXcQ\u3000', 'dQw4w9WgXcQ'],
  ['%2DQw4w9WgXcQ', '-Qw4w9WgXcQ'],
  ['%2dQw4w9WgXcQ', '-Qw4w9WgXcQ'],
  ['%20dQw4w9WgXcQ%09', 'dQw4w9WgXcQ'],
  ['%C2%A0dQw4w9WgXcQ%E2%80%89', 'dQw4w9WgXcQ'],
  ['%EF%BB%BFdQw4w9WgXcQ%E3%80%80', 'dQw4w9WgXcQ'],
  ['%E1%9A%80dQw4w9WgXcQ%E2%81%9F%E2%80%A8', 'dQw4w9WgXcQ'],
  [' '.repeat(1024 - CODIGO.length) + CODIGO, CODIGO], // 1024: no limite
]

/** Não são código: seguem a normalização de sempre. */
export const ROTULOS: ReadonlyArray<string> = [
  'Banner_V2',
  'Pinned Comment',
  '-Promo--Natal-',
  'dQw4w9WgXcQx',
  'dQw4w9WgXc',
  'Edição Hoje',
  'Versão.Nova',
  'dQw4w9 gXcQ',
  '%252DQw4w9WgXcQ',
  '%2DQw4w9WgXcQ%',
  'dQw4w9WgXcQ%E2',
  'dQw4w9WgXcQ%00',
  'dQw4w9WgXcQ%C3%A9',
  ' '.repeat(1025 - CODIGO.length) + CODIGO, // 1025: passou do limite
  '%20'.repeat(400) + CODIGO, // longo que decodifica para 11 caracteres
  '',
]
