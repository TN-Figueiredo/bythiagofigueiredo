// Só caminho relativo do próprio site (D15). `padrao` é o destino de cada área.
export function destinoSeguro(next: unknown, padrao = '/cms'): string {
  if (typeof next !== 'string' || !/^\/(?!\/)[^\\\x00-\x1f\x7f]*$/.test(next)) return padrao
  // Segmentos de ponto não podem normalizar o caminho para `//...`.
  return new URL(next, 'http://site.invalid').pathname.startsWith('//') ? padrao : next
}

// Ruling T21b: o middleware leva só o pathname em `next` e deixa `ia` solto no
// login. Recompõe `?ia=` somente para `next` EXATO `/cms/conectar-ia` e `ia`
// exata chatgpt|claude; o resultado ainda passa por destinoSeguro.
export function destinoDoLogin(next: unknown, ia: unknown): string {
  if (next === '/cms/conectar-ia' && (ia === 'chatgpt' || ia === 'claude')) {
    return destinoSeguro(`${next}?ia=${ia}`)
  }
  return destinoSeguro(next)
}
