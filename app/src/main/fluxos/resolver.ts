// O resolvedor único dos fluxos (1.9.9, §0.2.4): quem é o agente de uma referência de destino, agora, com as sessões
// vivas do espaço. A regra fica em ./agente (pura, com prova); aqui só entra o mundo.
import type { Referencia } from '../../shared/fluxos/tipos'
import { coordenadorDoEspaco } from '../dados'
import { sessoesDoEspaco } from '../terminais'
import { acharAgente, acharEntrega, acharTodos, type AgenteAchado, type AgentesDoEspaco } from './agente'

/** Os cartões do espaço agora (como o `maestroDo` de main/kanban.ts) e a função do coordenador. */
export function agentesDoEspaco(espacoId: string, alcance?: ReadonlySet<string>): AgentesDoEspaco {
  return {
    ...(alcance ? { alcance } : {}),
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
export const acharAgenteNoEspaco = (espacoId: string, ref: Pick<Referencia, 'id' | 'nome'>, alcance?: ReadonlySet<string>): AgenteAchado =>
  acharAgente(ref, agentesDoEspaco(espacoId, alcance))

/** Todos os cartões de uma referência agora (a função traz todos os vivos dela). */
export const acharTodosNoEspaco = (espacoId: string, ref: Pick<Referencia, 'id' | 'nome'>): string[] => acharTodos(ref, agentesDoEspaco(espacoId))

/** Para quem volta a entrega do recado (`entregaPara` ausente = o coordenador; sem coordenador, ninguém). */
export const acharEntregaNoEspaco = (espacoId: string, entregaPara: Referencia | undefined, alcance?: ReadonlySet<string>): AgenteAchado =>
  acharEntrega(entregaPara, agentesDoEspaco(espacoId, alcance))

/** `undefined` = ninguém agora (sem coordenador, ninguém da função aberto, "a escolher"). */
export function resolverAgente(espacoId: string, ref: Pick<Referencia, 'id' | 'nome'>, alcance?: ReadonlySet<string>): string | undefined {
  const r = acharAgenteNoEspaco(espacoId, ref, alcance)
  return 'id' in r ? r.id : undefined
}
