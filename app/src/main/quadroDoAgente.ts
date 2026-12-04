import { webContents } from 'electron'
import { semRoubarFoco, semFocoNestaChamada } from './semFoco'
import { randomUUID } from 'node:crypto'
import { CANAIS_AGENTES, type PedidoDoAgente } from '../shared/api'
import { abrirJanela, donoDe } from './janelas'
import { esperarRespostaDaJanela, type Pendente, type RespostaDaJanela } from './respostaDaJanela'

export const esperar = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

// ---------- pedidos que mexem no quadro: vão para a janela dona do espaço ----------

export const respostas = new Map<string, Pendente>()
export { semRoubarFoco }

/** Janelas cujo renderer anunciou `pronta`: já carregou o espaço e instalou o atendente (ver `abrirJanelaPronta`). */
export const janelasProntas = new Set<number>()

export function janelaDoEspaco(espacoId: string) {
  const dono = donoDe(espacoId)
  const janela = dono !== undefined ? webContents.fromId(dono) : undefined
  return janela && !janela.isDestroyed() ? janela : undefined
}

/**
 * Uma janela reservada ainda está carregando: espera ela anunciar `pronta` (carregou o espaço). Se a janela aberta por
 * este pedido já anunciou e não é dona do espaço, o espaço não carregou: recusa na hora, sem esperar o prazo.
 */
export async function abrirJanelaPronta(espacoId: string, opcoes?: { semFoco?: boolean }): Promise<{ jaEstavaAberta: boolean }> {
  const jaEstavaAberta = !!janelaDoEspaco(espacoId)
  const aberta = abrirJanela(espacoId, { semFoco: opcoes?.semFoco ?? semFocoNestaChamada() })
  if (!aberta) throw new Error('não consegui abrir uma janela para este espaço')
  const idAberta = aberta.webContents.id
  for (const limite = Date.now() + 10_000; Date.now() < limite; await esperar(50)) {
    const janela = janelaDoEspaco(espacoId)
    if (janela && janelasProntas.has(janela.id)) return { jaEstavaAberta }
    if (!jaEstavaAberta && janelasProntas.has(idAberta) && janela?.id !== idAberta) throw new Error(`não consegui carregar o espaço ${espacoId}`)
  }
  throw new Error('a janela do espaço não ficou pronta em 10 s (ainda carregando o espaço); nada foi feito; tente de novo')
}

/** Quanto a janela tem para responder: abrir e trocar de modelo esperam o agente subir, o resto é imediato. */
function prazoDaJanela(pedido: PedidoDoAgente): number {
  const lento = pedido.tipo === 'abrir' || pedido.tipo === 'modelo' || (pedido.tipo === 'usuario' && (pedido.acao === 'abrir' || pedido.acao === 'modelo'))
  return lento ? 30_000 : 10_000
}

/**
 * `depois` (1.9.8, Q3): se o prazo acabar, quem chamou recebe `semResposta` e a resposta atrasada, se vier, vai para
 * `depois` (uma vez só, até o teto do módulo). Só para ações que a janela termina sozinha (abrir, fechar).
 */
export function pedirAJanela(pedido: PedidoDoAgente, opcoes?: { depois?: (r: RespostaDaJanela) => void; prazo?: number }): Promise<RespostaDaJanela> {
  const janela = janelaDoEspaco(pedido.espacoId)
  if (!janela) {
    return Promise.resolve({ ok: false, erro: 'o espaço deste terminal não está aberto em nenhuma janela; peça ao usuário para abri-lo' })
  }
  const id = randomUUID()
  const prazo = opcoes?.prazo ?? prazoDaJanela(pedido)
  return esperarRespostaDaJanela({
    respostas,
    id,
    janela: janela.id,
    prazo,
    erroDoPrazo: `a janela não respondeu em ${prazo / 1000} s; a ação PODE ter sido feita: confira com 'ork quadro' antes de repetir`,
    enviar: () => janela.send(CANAIS_AGENTES.pedido, id, pedido),
    depois: opcoes?.depois
  })
}
