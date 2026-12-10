import { useState } from 'react'
import { usarLoja } from '../estado/loja'
import { CartaoDoPedido, verQuemPediu } from '../chat/PedidoPreso'
import { avisosDaJanela, deslocamentoDoAviso, pedidosForaDoChat, usarPedidosDeAprovacao, usarTemBarraNaPagina } from '../chat/usarAprovacao'
import '../estilos/chat.css'
import '../estilos/chat-aprovacao.css'

/**
 * 1.9.15 (F2, D1.7): o pedido de aprovação cuja raiz NÃO é conversa em chat (Claude em terminal, Codex, shell, ou uma
 * conversa fechada) não tem barra onde ficar preso: aparece aqui, em qualquer página, com Aprovar e Recusar. Nada supõe
 * Maestro: qualquer cartão de terminal pode ter a chave.
 * Revisão do lote (M2): no canto de baixo, à esquerda da área de conteúdo, onde não há controle fixo (o enviar e o painel do
 * time ficam à direita; os filtros do Kanban e as ferramentas do Quadro, em cima). Na página Chat com conversa aberta ele nem
 * flutua: entra acima da barra, como o pedido preso. No máximo 2; com mais, o contador "1 de 3 ‹ ›" anda a fila.
 */
export function AvisoDeAprovacao() {
  const espaco = usarLoja((e) => e.espaco)
  const pagina = usarLoja((e) => e.paginaAtiva)
  const temBarra = usarTemBarraNaPagina()
  const todos = usarPedidosDeAprovacao(espaco?.id)
  const [deslocamento, pôrDeslocamento] = useState(0)
  const fora = pedidosForaDoChat(todos, espaco)
  const n = fora.length
  // L4 (r2): o deslocamento volta a 0 quando a fila muda de cabeça (o mais antigo foi decidido: fila nova) e com 2 ou menos
  const cabeca = fora[0]?.id
  const [cabecaVista, pôrCabeca] = useState(cabeca)
  if (cabecaVista !== cabeca) {
    pôrCabeca(cabeca)
    pôrDeslocamento(0)
  } else if (n <= 2 && deslocamento !== 0) {
    pôrDeslocamento(0)
  }
  const desl = deslocamentoDoAviso(n, cabecaVista !== cabeca ? 0 : deslocamento)
  const { mostrar } = avisosDaJanela(fora, 2, desl)
  const primeiro = n ? ((desl % n) + n) % n : 0
  if (!mostrar.length || (pagina === 'chat' && temBarra)) return null
  return (
    <div className="aprov-aviso" data-teste="aprov-aviso" role="region" aria-label={fora.length === 1 ? 'Pedido de aprovação' : `${fora.length} pedidos de aprovação`}>
      {mostrar.map((p) => (
        <CartaoDoPedido key={p.id} pedido={p} mais={0} compacto aoVer={verQuemPediu(espaco, p.deId)} />
      ))}
      {n > mostrar.length && (
        // M2b (Designer §7.1): nada some da fila sem aviso: o contador diz qual é o de cima e o ‹ › anda um a um
        <div className="aprov-aviso-contador" data-teste="aprov-aviso-mais" role="group" aria-label="Fila de pedidos">
          <button type="button" data-teste="aprov-aviso-anterior" title="Pedido anterior" aria-label="Pedido anterior" onClick={() => pôrDeslocamento(desl - 1)}>‹</button>
          <span data-teste="aprov-aviso-posicao" aria-live="polite">{primeiro + 1} de {n}</span>
          <button type="button" data-teste="aprov-aviso-proximo" title="Próximo pedido" aria-label="Próximo pedido" onClick={() => pôrDeslocamento(desl + 1)}>›</button>
        </div>
      )}
    </div>
  )
}
