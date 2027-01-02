// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { DIAS_NECESSARIOS, cartaoDaSubida, celulaDaSubida, type EntradaDaSubida } from '@/app/cms/(authed)/youtube/competitors/_historico/medidas/subida-model'

const medida = <T,>(valor: T) => ({ estado: 'medido' as const, valor, n: 1, janela: { de: null, ate: null, dias: null }, notas: [] })
const ent = (o: Partial<EntradaDaSubida>): EntradaDaSubida => ({
  hojeSP: '2026-10-16', semanal: false, saiu: false, diasDeContagem: 15, subidas: medida([]), mudancas: [],
  inicioDaContagem: '2026-10-03', publicadoAntesDoInicio: false, ...o,
})

describe('E5a T20, subida', () => {
  it('a subida pede 2 janelas de 7 dias mais 1', () => {
    expect(DIAS_NECESSARIOS).toBe(15)
  })
  it('menos de 15 dias: "são N. Faltam M: fecha em dd/mm" e N mais M dá o que a regra pede', () => {
    const c = cartaoDaSubida(ent({ diasDeContagem: 9, subidas: { estado: 'nao_medido', motivo: 'sem_leitura', notas: [] } }))
    expect(c.tipo).toBe('nao_medido')
    if (c.tipo !== 'nao_medido') return
    expect(c.motivo).toBe('faltam_dias')
    expect(c.texto).toContain('são 9')
    expect(c.texto).toContain(`Faltam ${DIAS_NECESSARIOS - 9}`)
    expect(c.texto).toContain('fecha em 22/10')
    expect(c.feitos + (DIAS_NECESSARIOS - 9)).toBe(DIAS_NECESSARIOS)
  })
  it('contagem por semana: inconclusivo, sem hachura', () => {
    const c = cartaoDaSubida(ent({ semanal: true }))
    expect(c.tipo).toBe('inconclusivo')
    expect(celulaDaSubida(c, 15).valor).toBe('leitura por semana')
  })
  it('15 dias inteiros e nenhuma subida: "＝ Sem subida"', () => {
    const c = cartaoDaSubida(ent({}))
    expect(c.tipo).toBe('sem_subida')
    if (c.tipo === 'sem_subida') expect(c.titulo).toBe('＝ Sem subida')
    expect(celulaDaSubida(c, 15)).toMatchObject({ valor: 'nenhuma', razao: '＝' })
  })
  it('vídeo que saiu: "a subida não vai ser medida"', () => {
    const c = cartaoDaSubida(ent({ saiu: true, diasDeContagem: 4, subidas: { estado: 'nao_medido', motivo: 'sem_leitura', notas: [] } }))
    expect(c.tipo).toBe('nao_medido')
    if (c.tipo === 'nao_medido') expect(c.texto).toContain('a subida não vai ser medida')
  })
  it('série não lida: não carregou, nunca "sem subida"', () => {
    expect(cartaoDaSubida(ent({ subidas: null })).tipo).toBe('nao_carregou')
  })
  it('nenhuma frase diz "depois da troca" nem afirma causa', () => {
    const c = cartaoDaSubida(ent({ subidas: medida([{ dia: '2026-10-10', ganho7: 5000, ganho7Antes: 1000, fator: 5, mudancasAntes: [] }]), mudancas: null }))
    const txt = JSON.stringify(c)
    expect(txt).not.toMatch(/depois da troca/i)
    if (c.tipo === 'subiu') {
      expect(c.listaCarregou).toBe(false)
      expect(c.nota).toContain('coincidências')
    }
  })
})

describe('L108 T5c, subida e o que está no arquivo (relógio fixo)', () => {
  const dia = (d: string): number => Date.parse(`${d}T03:00:00Z`)
  const arq = (o: Partial<NonNullable<EntradaDaSubida['arquivo']>> = {}): NonNullable<EntradaDaSubida['arquivo']> => ({
    onlineDesde: dia('2026-10-01'), lido: true, coleta: dia('2026-03-01'), publicadoEmMs: dia('2026-05-10'), agoraMs: Date.parse('2026-12-30T15:00:00Z'), ...o,
  })
  const semLeitura = { estado: 'nao_medido' as const, motivo: 'sem_leitura' as const, notas: [] }
  const nada = { estado: 'nao_medido' as const, motivo: 'serie_diaria_incompleta' as const, notas: [] }
  const FRASE = 'Antes disso, os dados estão no arquivo'
  const NAO_LIDO = 'Não foi possível ler desde quando há dado online. Recarregue a página.'
  const casos: Partial<EntradaDaSubida>[] = [
    {}, { diasDeContagem: 9, subidas: semLeitura }, { diasDeContagem: 20, subidas: nada }, { saiu: true, diasDeContagem: 4, subidas: semLeitura },
  ]

  it('série inteira online: igual, byte a byte, ao cartão sem arquivo', () => {
    const inteiras = [
      arq({ onlineDesde: null }),
      arq({ onlineDesde: dia('2026-05-10') }),
      // o canal entrou depois do online desde: nada deste vídeo saiu
      arq({ coleta: dia('2026-10-05') }),
      // não lido, mas o vídeo é mais novo que o garantido
      arq({ lido: false, onlineDesde: null, publicadoEmMs: dia('2026-11-01') }),
    ]
    for (const c of casos) {
      for (const arquivo of inteiras) {
        expect(JSON.stringify(cartaoDaSubida(ent({ ...c, arquivo })))).toBe(JSON.stringify(cartaoDaSubida(ent(c))))
      }
    }
  })
  it('parte no arquivo, sem subida no que está online: título, texto e célula dizem desde quando', () => {
    const c = cartaoDaSubida(ent({ arquivo: arq(), primeiroAvaliavel: '2026-10-08' }))
    expect(c.tipo).toBe('sem_subida')
    if (c.tipo !== 'sem_subida') return
    expect(c.titulo).toBe('＝ Sem subida desde 08/10/2026')
    const base = cartaoDaSubida(ent({}))
    expect(base.tipo === 'sem_subida' && c.texto).toBe(base.tipo === 'sem_subida' && `${base.texto} Para medir um dia são precisos os 7 anteriores, e antes de 01/10/2026 os dados estão no arquivo.`)
    expect(celulaDaSubida(c, 80)).toMatchObject({ valor: 'nenhuma', sub: 'desde 08/10/2026' })
  })
  it('parte no arquivo, faltam dias: não promete ler o que já foi lido', () => {
    const c = cartaoDaSubida(ent({ diasDeContagem: 9, subidas: semLeitura, arquivo: arq() }))
    expect(c.tipo).toBe('nao_medido')
    if (c.tipo !== 'nao_medido') return
    expect(c.texto).toBe(`Precisa de 15 dias de leitura por dia (7 antes, o dia da subida e 7 depois). Há 9 dias de leitura online, de 01/10/2026 em diante. ${FRASE}`)
    expect(c.fechaEm).toBeNull()
    expect(celulaDaSubida(c, 9).sub).toBe('parte no arquivo')
  })
  it('um só dia online: singular', () => {
    const c = cartaoDaSubida(ent({ diasDeContagem: 1, subidas: semLeitura, arquivo: arq() }))
    expect(c.tipo === 'nao_medido' && c.texto).toContain('Há 1 dia de leitura online, de 01/10/2026 em diante.')
  })
  it('subida medida sem a série lida e parte no arquivo: a leitura falhou, não "faltam leituras"', () => {
    const subidas = { estado: 'medido' as const, valor: [{ dia: '2026-10-20', t: dia('2026-10-20'), ganho7: 35_000, ganho7Antes: 70, fator: 500 }], notas: [] }
    const c = cartaoDaSubida(ent({ diasDeContagem: null, subidas, arquivo: arq() }))
    expect(c.tipo).toBe('nao_carregou')
  })
  it('parte no arquivo, sem trecho seguido ou vídeo que saiu: a mesma frase', () => {
    for (const o of [casos[2]!, casos[3]!]) {
      const c = cartaoDaSubida(ent({ ...o, arquivo: arq() }))
      expect(c.tipo === 'nao_medido' && c.texto).toContain('desde 01/10/2026')
      expect(c.tipo === 'nao_medido' && c.texto.endsWith(FRASE)).toBe(true)
    }
  })
  it('online desde não lido e vídeo mais velho que o garantido: não afirma nada', () => {
    for (const o of casos) {
      const c = cartaoDaSubida(ent({ ...o, arquivo: arq({ lido: false, onlineDesde: null }) }))
      expect(c).toEqual({ tipo: 'nao_carregou', frase: NAO_LIDO })
      expect(celulaDaSubida(c, 15)).toMatchObject({ estado: 'nao_carregou', valor: null })
    }
  })
  it('subida depois do primeiro dia avaliável: o começo é real, fica como está', () => {
    const subidas = medida([{ dia: '2026-10-10', ganho7: 5000, ganho7Antes: 1000, fator: 5, mudancasAntes: [] }])
    for (const arquivo of [arq(), arq({ lido: false, onlineDesde: null })]) {
      expect(cartaoDaSubida(ent({ subidas, arquivo, primeiroAvaliavel: '2026-10-08' }))).toEqual(cartaoDaSubida(ent({ subidas })))
    }
  })
})
