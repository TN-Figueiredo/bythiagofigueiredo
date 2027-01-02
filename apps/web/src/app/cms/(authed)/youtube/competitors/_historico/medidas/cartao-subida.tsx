/**
 * E5a Tarefa 21a: o cartão da subida (M5). Cinco formas: subiu (faixa verde com forma e palavra), sem subida ("＝"), não medido com a barra
 * de dias ("são N. Faltam M: fecha em dd/mm"), inconclusivo (contagem por semana: caixa neutra, nunca a hachura rosa) e não carregou.
 * Nenhuma frase afirma causa; a lista das mudanças dos 14 dias antes leva a nota fixa de coincidência. Componente de servidor.
 */
import { NaoMedido } from '../../_chrome/medidas/marcas'
import { PastilhaAusencia } from '../../_chrome/ausencia/pastilhas'
import type { CartaoDaSubida } from './subida-model'
import './historico-medidas.css'

export function CartaoSubida({ cartao }: { cartao: CartaoDaSubida }) {
  switch (cartao.tipo) {
    case 'nao_carregou':
      return <section className="hv-card" aria-label="Subida" data-subida="nao_carregou"><PastilhaAusencia estado="falhou" motivo="Subida" /><p className="hv-fr hv-mut">{cartao.frase}</p></section>
    case 'inconclusivo':
      return (
        <section className="hv-incl hv-card" aria-label="Subida" data-subida="inconclusivo">
          <span className="hv-neu">{cartao.titulo}</span>
          <p className="hv-fr">{cartao.texto}</p>
          <p className="hv-mut">{cartao.info}</p>
        </section>
      )
    case 'sem_subida':
      return <section className="hv-card" aria-label="Subida" data-subida="sem_subida"><h2 className="hv-fr"><b>{cartao.titulo}</b></h2><p className="hv-fr">{cartao.texto}</p></section>
    case 'subiu': {
      // o aviso de leitura que falhou não sai em verde: verde é só "subiu"
      const corte = cartao.ouAntes === 'nao_se_sabe' ? cartao.fraseTopo.indexOf('. ') + 1 : 0
      const topo = corte > 0 ? cartao.fraseTopo.slice(0, corte) : cartao.fraseTopo
      return (
        <section className="hv-sub" aria-label="Subida" data-subida="subiu">
          <p className="hv-fr"><b className="hv-up">{topo}</b>{corte > 0 ? <>{' '}<span className="hv-mut">{cartao.fraseTopo.slice(corte + 1)}</span></> : null}</p>
          {cartao.lista === null ? null : <p className="hv-lista" data-lista-dos-antes={cartao.listaCarregou ? 'lida' : 'nao_lida'}>{cartao.lista}</p>}
          {cartao.nota === null ? null : <p className="hv-nota">{cartao.nota}</p>}
        </section>
      )
    }
    case 'nao_medido': {
      const pc = Math.max(2, Math.min(100, (100 * cartao.feitos) / cartao.total))
      return (
        <section className="hv-card" aria-label="Subida" data-subida="nao_medido" data-motivo={cartao.motivo}>
          <div className="hv-nmb2">
            <div className="mot"><NaoMedido curta={cartao.curto} longa={cartao.texto} /><b>{cartao.titulo}</b></div>
            {cartao.motivo === 'faltam_dias' ? (
              <div className="hv-pg" role="img" aria-label={`Dias de leitura: ${cartao.feitos} de ${cartao.total}`}><span className="hv-pg-f" style={{ width: `${pc}%` }} /><span className="hv-pg-r" /></div>
            ) : null}
            <p className="hv-fr">{cartao.texto}.</p>
          </div>
        </section>
      )
    }
  }
}
