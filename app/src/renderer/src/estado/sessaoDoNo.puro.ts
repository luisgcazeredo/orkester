/** O que o principal descobriu da conversa de um cartão: id novo = grava; id VAZIO = esquecer (N4: thread do Codex que nunca teve rollout). Sem mudança, devolve o mesmo objeto. */
export function comSessaoDoPrincipal<N extends { sessao?: string }>(n: N, sessao: string): N {
  if (!sessao) {
    if (n.sessao === undefined) return n
    const { sessao: _antiga, ...resto } = n
    return resto as N
  }
  return n.sessao === sessao ? n : { ...n, sessao }
}
