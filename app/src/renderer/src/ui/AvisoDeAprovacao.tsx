import { useState } from 'react'
import { usarLoja } from '../estado/loja'
import { CartaoDoPedido, ContadorDaFila, verQuemPediu } from '../chat/PedidoPreso'
import { pedidosForaDoChat, usarPedidosDeAprovacao, usarTemBarraNaPagina } from '../chat/usarAprovacao'
import '../estilos/chat.css'
import '../estilos/chat-aprovacao.css'

/**
 * 1.9.15 (F2, D1.7): o pedido de aprovação cuja raiz NÃO é conversa em chat (Claude em terminal, Codex, shell, ou uma
 * conversa fechada) não tem barra onde ficar preso: aparece aqui, em qualquer página, com Aprovar e Recusar. Nada supõe
 * Maestro: qualquer cartão de terminal pode ter a chave.
 * Revisão do lote (M2): no canto de baixo, à esquerda da área de conteúdo, onde não há controle fixo (o enviar e o painel do
 * time ficam à direita; os filtros do Kanban e as ferramentas do Quadro, em cima). Na página Chat com conversa aberta ele nem
 * flutua: entra acima da barra, como o pedido preso. No máximo 2; com mais, o contador "1–2 de 3 ‹ ›" anda a fila de um em um
 * (D4, 1.9.16: ela não gira; ‹ apaga no começo e › no fim).
 */
const MAXIMO = 2

export function AvisoDeAprovacao() {
  const espaco = usarLoja((e) => e.espaco)
  const pagina = usarLoja((e) => e.paginaAtiva)
  const temBarra = usarTemBarraNaPagina()
  const todos = usarPedidosDeAprovacao(espaco?.id)
  const [deslocamento, pôrDeslocamento] = useState(0)
  const fora = pedidosForaDoChat(todos, espaco)
  const n = fora.length
  // L4 (r2): o deslocamento volta a 0 quando a fila muda de cabeça (o mais antigo foi decidido: fila nova)
  const cabeca = fora[0]?.id
  const [cabecaVista, pôrCabeca] = useState(cabeca)
  if (cabecaVista !== cabeca) {
    pôrCabeca(cabeca)
    pôrDeslocamento(0)
  }
  // D4: a fila não gira: o deslocamento vai de 0 até n menos os que cabem (2), então nunca aparece "3 e 1"
  const ultimo = Math.max(0, n - MAXIMO)
  const desl = Math.min(Math.max(cabecaVista !== cabeca ? 0 : deslocamento, 0), ultimo)
  const mostrar = fora.slice(desl, desl + MAXIMO)
  if (!mostrar.length || (pagina === 'chat' && temBarra)) return null
  return (
    <div className="aprov-aviso" data-teste="aprov-aviso" role="region" aria-label={fora.length === 1 ? 'Pedido de aprovação' : `${fora.length} pedidos de aprovação`}>
      {mostrar.map((p) => (
        <CartaoDoPedido key={p.id} pedido={p} mais={0} compacto aoVer={verQuemPediu(espaco, p.deId)} />
      ))}
      {n > MAXIMO && (
        // M2b (Designer §7.1): nada some da fila sem aviso: o contador diz quais estão à vista e o ‹ › anda um a um
        <ContadorDaFila inicio={desl} aVista={mostrar.length} total={n} aoAnterior={() => pôrDeslocamento(desl - 1)} aoProximo={() => pôrDeslocamento(desl + 1)} />
      )}
    </div>
  )
}
