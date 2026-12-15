/**
 * 1.9.16: a troca de um cartão reabre o processo, exceto num caso: Codex em chat que segue Codex em chat, com o mesmo
 * comando, e só modelo/esforço mudaram (o motor lê a espec a cada `turn/start`; reabrir mataria o turno).
 * A decisão olha o processo que está VIVO (agente e comando de quando abriu), não a espec nova, que já chegou pelo `sincronizar`.
 */
export interface ProcessoVivoDaTroca {
  /** `motorDe(s)?.agente`; null quando o processo vivo não é um motor de chat (terminal, nada). */
  agente: string | null
  /** O comando com que o processo vivo foi aberto. */
  comando: string | undefined
}

export interface EspecNovaDaTroca {
  agente: string
  motor?: string
  comando?: string
}

export function trocaSoAjustaModelo(vivo: ProcessoVivoDaTroca, nova: EspecNovaDaTroca): boolean {
  return vivo.agente === 'codex' && nova.agente === 'codex' && nova.motor === 'chat' && (vivo.comando ?? '') === (nova.comando ?? '')
}

/**
 * Sem processo vivo (dormente depois de reiniciar, bloqueado, saiu): Codex em chat cuja espec ANTIGA e NOVA têm o mesmo agente
 * (codex), motor chat e mesmo comando — só modelo/esforço mudaram — apenas GRAVA a espec. O caminho completo apagaria o
 * histórico do chat e acordaria um processo que ninguém pediu. Não depende de o cartão já ter aberto um processo.
 */
/** O `antes` que chega do renderer, validado; sem ele (ou torto) a troca é a completa. */
export function antesDoPedido(x: unknown): EspecNovaDaTroca | undefined {
  const o = x as { agente?: unknown; motor?: unknown; comando?: unknown } | null | undefined
  if (!o || typeof o !== 'object' || typeof o.agente !== 'string') return undefined
  return { agente: o.agente, ...(typeof o.motor === 'string' ? { motor: o.motor } : {}), ...(typeof o.comando === 'string' ? { comando: o.comando } : {}) }
}

export function trocaSoGravaEspec(s: { temProcesso: boolean; antes: EspecNovaDaTroca | undefined }, nova: EspecNovaDaTroca): boolean {
  return (
    !!s.antes &&
    !s.temProcesso &&
    s.antes.agente === 'codex' && nova.agente === 'codex' &&
    s.antes.motor === 'chat' && nova.motor === 'chat' &&
    (s.antes.comando ?? '') === (nova.comando ?? '')
  )
}
