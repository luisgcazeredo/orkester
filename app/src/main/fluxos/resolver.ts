// O resolvedor único dos fluxos (1.9.9, §0.2.4): quem é o agente de uma referência de destino, agora, com as sessões
// vivas do espaço. A regra fica em ./agente (pura, com prova); aqui só entra o mundo.
import type { Referencia } from '../../shared/fluxos/tipos'
import { coordenadorDoEspaco } from '../dados'
import { sessoesDoEspaco } from '../terminais'
import { acharAgente, acharEntrega, type AgenteAchado, type AgentesDoEspaco } from './agente'

/** Os cartões do espaço agora (como o `maestroDo` de main/kanban.ts) e a função do coordenador. */
export function agentesDoEspaco(espacoId: string): AgentesDoEspaco {
  return {
    cartoes: sessoesDoEspaco(espacoId).map((s) => ({
      id: s.id,
      nome: s.espec.nome,
      funcao: s.espec.funcao,
      criadoPor: s.espec.criadoPor,
      agente: s.espec.agente,
      vivo: !!s.processo && !s.fim
    })),
    coordenador: coordenadorDoEspaco(espacoId)
  }
}

/** O id do cartão, ou o porquê de não haver ninguém. */
export const acharAgenteNoEspaco = (espacoId: string, ref: Pick<Referencia, 'id' | 'nome'>): AgenteAchado => acharAgente(ref, agentesDoEspaco(espacoId))

/** Para quem volta a entrega do recado (`entregaPara` ausente = o coordenador; sem coordenador, ninguém). */
export const acharEntregaNoEspaco = (espacoId: string, entregaPara: Referencia | undefined): AgenteAchado => acharEntrega(entregaPara, agentesDoEspaco(espacoId))

/** `undefined` = ninguém agora (sem coordenador, ninguém da função aberto, "a escolher"). */
export function resolverAgente(espacoId: string, ref: Pick<Referencia, 'id' | 'nome'>): string | undefined {
  const r = acharAgenteNoEspaco(espacoId, ref)
  return 'id' in r ? r.id : undefined
}
