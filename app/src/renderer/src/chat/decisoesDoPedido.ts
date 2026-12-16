// 1.9.16 (A-front): o que o pedido de permissão mostra, pelas decisões que o motor aceita. Puro (a prova roda no Node).
// Claude: `decisoes` ausente = os botões de sempre. Codex: `availableDecisions` do app-server, já em nomes (`accept`,
// `acceptWithExecpolicyAmendment`, `cancel`…). O motor só responde `accept` (Aceitar) e `decline` (Recusar): os outros
// nomes (`acceptForSession`, `acceptWithExecpolicyAmendment`) NUNCA viram botão (gravariam regra no config do usuário).

/** O texto pronto do bloqueio `sem-confianca` de um cartão Codex: sem "Confiar" (o Orkester nunca grava o config dele). */

export interface BotoesDoPedido {
  /** Aceitar. */
  aceitar: boolean
  /** Recusar (e Recusar com nota). Negar é sempre seguro: fica mesmo se o servidor não listou nada que o diga. */
  recusar: boolean
  /** "Aceitar e não perguntar mais" cabe (aceita este pedido e muda o modo). Só com `accept` oferecido. */
  aceitarSempre: boolean
}

export function botoesDoPedido(decisoes: readonly string[] | undefined): BotoesDoPedido {
  if (!decisoes) return { aceitar: true, recusar: true, aceitarSempre: true }
  const aceitar = decisoes.includes('accept')
  return { aceitar, recusar: true, aceitarSempre: aceitar }
}

/** O pedido veio do Codex? (só ele manda `decisoes`.) Vale para "Aceitar e não perguntar mais" também em comando. */
export const ehPedidoDoCodex = (decisoes: readonly string[] | undefined): boolean => decisoes !== undefined

/**
 * 1.9.17 (S4): "Aceitar e não perguntar mais" (muda para Aceitar edições) só aparece em EDIÇÃO, Claude ou Codex: aceitar
 * "sempre" um comando ou outra ação não é o que o modo "Aceitar edições" faz. Some quando o modo já cobre (Aceitar edições,
 * Sem perguntas) ou o cartão do principal não sugere.
 */
export function aceitarSempreCabe(e: { botaoAceitarSempre: boolean; tipo: string; modo: string; cartaoSugere?: boolean }): boolean {
  return e.botaoAceitarSempre && e.tipo === 'edicao' && (e.cartaoSugere ?? true) && e.modo !== 'acceptEdits' && e.modo !== 'bypassPermissions'
}
