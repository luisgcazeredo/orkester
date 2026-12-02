/**
 * (1.9.9, revisão V1 item 2) A janela só se anuncia "pronta" ao processo principal DEPOIS de carregar o espaço (ou de
 * falhar ao carregar: aí quem pediu recebe a recusa da caixa, não fica pendurado). O main só manda pedido de agente a
 * janela pronta e conta o prazo de quem pediu a partir daí; se a janela demora, o prazo estoura limpo no
 * `abrirJanelaPronta` ("nada foi feito") e nenhum pedido fica segurado para rodar depois.
 */
export async function carregarEAnunciar(carregar: () => Promise<void>, pronta: () => void): Promise<void> {
  try {
    await carregar()
  } finally {
    pronta()
  }
}
