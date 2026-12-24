/**
 * Único ponto que carrega @axe-core/playwright, que NÃO está no package.json: um import direto de pacote ausente
 * derruba a carga (e a listagem) da suíte inteira. Sem o pacote, só o teste que usa o axe é PULADO, com o motivo.
 * Falta: `npm i -D -E @axe-core/playwright@4.12.1 -w apps/web`; depois este arquivo pode sumir.
 */
import { test, type Page } from '@playwright/test'

interface Violacao {
  id: string
  impact?: string | null
  description: string
}
interface Axe {
  exclude(seletor: string): Axe
  analyze(): Promise<{ violations: Violacao[] }>
}
type AxeCtor = new (opcoes: { page: Page }) => Axe

function carregar(): AxeCtor | null {
  try {
    require.resolve('@axe-core/playwright')
  } catch {
    return null
  }
  const mod = require('@axe-core/playwright') as { default?: AxeCtor }
  return mod.default ?? (mod as unknown as AxeCtor)
}

class SemAxe implements Axe {
  constructor(_opcoes: { page: Page }) {
    test.skip(true, 'a11y NÃO medida: @axe-core/playwright não está instalado')
  }
  exclude(): Axe {
    return this
  }
  analyze(): Promise<{ violations: Violacao[] }> {
    return Promise.reject(new Error('@axe-core/playwright não está instalado'))
  }
}

const AxeBuilder: AxeCtor = carregar() ?? SemAxe
export default AxeBuilder
