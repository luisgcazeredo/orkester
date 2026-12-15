// N4 (1.9.16): uma thread NOVA do Codex só ganha o arquivo da conversa (rollout) no 1º turno. Medido no Codex 0.177.4: `thread/start`
// devolve o id, e um `thread/resume` desse id, sem turno nenhum, responde `no rollout found for thread id …`. Guardar o id logo
// no `iniciou` fazia o cartão "Codex 2" (Só no Chat, nenhuma mensagem) cair, ao reabrir o app, em "não abriu no modo chat".
// Puro: a prova roda no Node.

/** Eventos que só existem depois de um turno de verdade: aí a thread já tem rollout e o id pode ser guardado. */
const SO_DEPOIS_DE_UM_TURNO = new Set(['usuario', 'texto-delta', 'texto', 'pensamento', 'ferramenta-inicio', 'ao-vivo', 'ferramenta', 'resultado', 'permissao', 'fim'])

export const eventoDeTurno = (tipo: string): boolean => SO_DEPOIS_DE_UM_TURNO.has(tipo)

/**
 * O `thread/resume` falhou porque o id guardado nunca teve rollout (a conversa não tinha nenhuma mensagem): dá para esquecer o id e
 * abrir uma thread nova sem perder nada. Id que veio do terminal (descoberto no rollout, mensagens que o cache do chat não tem) NÃO: o cache vazio não prova conversa vazia. Com mensagem no cache (conversa de verdade que sumiu) NÃO também: segue o bloqueio com o motivo.
 */
export function idSemRollout(e: { agente: string; sessao?: string; nasceuNoChat: boolean; erro: string; temMensagem: boolean }): boolean {
  return e.agente === 'codex' && !!e.sessao && e.nasceuNoChat && /no rollout found/i.test(e.erro) && !e.temMensagem
}
