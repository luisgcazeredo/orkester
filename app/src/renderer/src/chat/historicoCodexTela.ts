import type { EstadoDoChat, EventoDoChat, ItemDoRetrato, ResultadoDoHistoricoDoCodex } from '../../../shared/chat'

// 1.9.17 (A-front): as regras da tela do histórico do Codex, sem React nem IPC (prova: historicoCodexTela.prova.mts).
// O retrato do cache aparece na hora; o histórico do app-server pode levar segundos e troca o retrato quando chega.

/** `nenhum` = não é caso de importar; `carregando` = pedido em curso ("carregando…" no bloco do terminal); `pronto`; `erro` (com o motivo na vista). */
export type SituacaoDoHistorico = 'nenhum' | 'carregando' | 'pronto' | 'erro'

/** Só Codex com `sessao` (threadId). Agente desconhecido (quem liga não disse): tenta, e o principal responde `ok:false` se não for Codex. */
export const deveImportarHistoricoCodex = (estado: Pick<EstadoDoChat, 'sessao' | 'bloqueio'> | null | undefined, agente?: string): boolean =>
  !!estado && !!estado.sessao && !estado.bloqueio && (agente === undefined || agente === 'codex')

/**
 * 1.9.17 (#449): o histórico também é pedido quando o ESTADO chega depois. Terminal → chat (e reabrir o app) liga a tela enquanto o app-server
 * ainda sobe: o retrato vem sem `sessao` (ela só existe depois do `iniciou`) e `deveImportarHistoricoCodex` dizia não, para sempre. Pede quando
 * ainda não pediu (`nenhum`) e o estado que chegou já tem a conversa e nenhum bloqueio.
 */
export const devePedirQuandoOEstadoChega = (situacao: SituacaoDoHistorico, estado: Pick<EstadoDoChat, 'sessao' | 'bloqueio'> | null | undefined, agente?: string): boolean =>
  situacao === 'nenhum' && deveImportarHistoricoCodex(estado, agente)

/** O texto do bloco "── do terminal · N ──" enquanto o histórico não chegou. */
export const rotuloDoBlocoDoTerminal = (situacao: SituacaoDoHistorico, mensagens: number): string =>
  situacao === 'carregando' ? 'do terminal · carregando…' : mensagens > 0 ? `do terminal · ${mensagens}` : ''

export interface DecisaoDoHistorico {
  situacao: SituacaoDoHistorico
  /** Trocar os itens da conversa pelos do resultado (só quando deu certo). */
  trocar: boolean
  mensagensDoTerminal?: number
  truncado: boolean
  motivo: string
}

/** O que fazer com a resposta do principal. Falhou: o retrato do cache fica, com o motivo à mão (nunca some calado). */
export function decidirHistorico(r: ResultadoDoHistoricoDoCodex | null): DecisaoDoHistorico {
  if (!r) return { situacao: 'erro', trocar: false, truncado: false, motivo: 'Não consegui ler o histórico do Codex.' }
  if (!r.ok) return { situacao: 'erro', trocar: false, truncado: false, motivo: r.motivo }
  return { situacao: 'pronto', trocar: true, mensagensDoTerminal: r.mensagensDoTerminal, truncado: r.truncado === true, motivo: '' }
}

// ---------- sem duplicata: o que chegou ao vivo e já veio no histórico ----------

/** O id da ação de um evento que a toca (`ao-vivo` também), ou undefined. */
const idDaAcao = (ev: EventoDoChat): string | undefined =>
  ev.tipo === 'ferramenta-inicio' || ev.tipo === 'ferramenta' || ev.tipo === 'resultado' || ev.tipo === 'ao-vivo' ? ev.id : ev.tipo === 'permissao' ? ev.pedido.usoId : ev.tipo === 'permissao-resolvida' ? ev.usoId : undefined

/** A chave de um evento COM id (ferramenta, resultado, pedido): vale uma vez só. Sem id, não há chave (nunca se descarta por igualdade). */
function chaveComId(ev: EventoDoChat): string | undefined {
  switch (ev.tipo) {
    case 'ferramenta-inicio':
    case 'ferramenta':
    case 'resultado':
      return `${ev.tipo}|${ev.id}`
    case 'permissao':
      return `permissao|${ev.pedido.usoId}`
    case 'permissao-resolvida':
      return `permissao-resolvida|${ev.usoId}`
    default:
      return undefined
  }
}

/**
 * Dos eventos que chegaram ao vivo enquanto o histórico vinha, os que o histórico ainda NÃO tem.
 * - Com id (ferramenta, resultado, pedido): vale uma vez só por id. `ao-vivo` de ação que o histórico já terminou é descartado.
 * - Sem id (`fim`, `aviso`, fala do usuário, `estado`…): SEMPRE entra. Igualdade não prova duplicata (um `fim` igual ao da
 *   rodada anterior é a rodada nova acabando; descartá-lo deixaria a conversa presa em "trabalhando").
 * - Fala em construção: os `texto-delta` de uma fala cujo `texto` final o histórico já tem saem junto com ele (senão sobra um
 *   parcial preso). Os deltas de uma fala que ainda corre (sem `texto` depois) entram.
 */
export function eventosQueFaltam(ao_vivo: readonly EventoDoChat[], itens: readonly ItemDoRetrato[]): EventoDoChat[] {
  const chaves = new Set(itens.map((i) => chaveComId(i.evento)).filter((k): k is string => !!k))
  // 1.9.19 F4: cada fala do histórico cobre UMA fala ao vivo igual (com ou sem delta). Duas iguais ao vivo e uma no histórico: a segunda é rodada nova e entra.
  const falasDoHistorico = new Map<string, number>()
  for (const i of itens) if (i.evento.tipo === 'texto') falasDoHistorico.set(i.evento.texto, (falasDoHistorico.get(i.evento.texto) ?? 0) + 1)
  const terminadas = new Set(itens.filter((i) => i.evento.tipo === 'resultado' || i.evento.tipo === 'ferramenta').map((i) => idDaAcao(i.evento)))
  const usadas = new Set<string>()
  const saida: EventoDoChat[] = []
  let deltas: EventoDoChat[] = [] // deltas desde a última fala fechada, já em `saida`
  for (const ev of ao_vivo) {
    if (ev.tipo === 'texto-delta') {
      saida.push(ev)
      deltas.push(ev)
      continue
    }
    if (ev.tipo === 'texto') {
      const restam = falasDoHistorico.get(ev.texto) ?? 0
      if (restam > 0) {
        // a fala inteira já veio no histórico: some ela (com ou sem delta) e o que se escreveu dela
        falasDoHistorico.set(ev.texto, restam - 1)
        for (const d of deltas) saida.splice(saida.indexOf(d), 1)
        deltas = []
        continue
      }
      deltas = []
      saida.push(ev)
      continue
    }
    if (ev.tipo === 'ao-vivo') {
      if (!terminadas.has(ev.id)) saida.push(ev)
      continue
    }
    const k = chaveComId(ev)
    if (k) {
      if (chaves.has(k) || usadas.has(k)) continue
      usadas.add(k)
    }
    saida.push(ev)
  }
  return saida
}
