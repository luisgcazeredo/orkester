// Quem é o agente de uma referência de destino (recado, entregar para, Consultar agente e responsável), na hora. Puro:
// as sessões do espaço e o coordenador chegam de fora (main/fluxos/resolver.ts), e a prova roda no Node.
//
// Um id de cartão é ele mesmo. `{ id: 'funcao', nome }` é o agente vivo com essa função; `maestro` é o coordenador do
// espaço (a função que o espaço escolheu; `null` = o espaço não tem coordenador). A regra é uma só, a do coordenador
// (`escolherMaestro`): Claude ou Codex vivo, shell não conta; com mais de um, o que não foi aberto por outro agente.
import type { Referencia } from '../../shared/fluxos/tipos'
import type { CandidatoAMaestro } from '../../shared/kanban'
// Node executa as provas TypeScript diretamente e precisa da extensão nestes imports de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { agentesDaFuncao, escolherMaestro } from '../../shared/kanban.ts'
// @ts-expect-error idem
import { REF_COORDENADOR, REF_FUNCAO } from '../../shared/fluxos/nos.ts'
// @ts-expect-error idem
import { nomeNoCabecalho } from '../../shared/automacoes.ts'

/** Os cartões do espaço agora e a função do coordenador (`coordenadorDoEspaco`). */
export interface AgentesDoEspaco {
  cartoes: readonly CandidatoAMaestro[]
  coordenador: string | null
  /**
   * Só em fluxo **de agente** (1.9.10, D2): os cartões que o `ork` do autor alcança. "O agente com a função X" escolhe
   * primeiro entre eles; sem nenhum ao alcance, vale a regra de sempre (e o alcance recusa depois, como hoje).
   * Ausente = fluxo do usuário: nada muda.
   */
  alcance?: ReadonlySet<string>
}

/** O porquê, quando o espaço não tem coordenador (`coordenador: null`). */
export const SEM_COORDENADOR = 'não há coordenador neste espaço'

/**
 * O que a função prefere num fluxo de agente (D2): o alcance do autor, ele mesmo incluído. Sem autor (fluxo do usuário) ou
 * sem sessão do autor (`alcance` nulo): ausente, e vale a regra de sempre.
 */
export const alcanceParaPreferir = (autor: string | undefined, alcance: ReadonlySet<string> | null): ReadonlySet<string> | undefined =>
  autor && alcance ? new Set([...alcance, autor]) : undefined

/** O id do cartão, ou o porquê de não haver ninguém (vai depois de `sem-destino: `). */
export type AgenteAchado = { id: string } | { sem: string }

export function acharAgente(ref: Pick<Referencia, 'id' | 'nome'>, e: AgentesDoEspaco): AgenteAchado {
  if (ref.id === REF_COORDENADOR) {
    if (e.coordenador === null) return { sem: SEM_COORDENADOR }
    const m = escolherMaestro(e.cartoes, e.coordenador)
    return m ? { id: m.id } : { sem: 'não há coordenador aberto neste espaço' }
  }
  if (ref.id === REF_FUNCAO) {
    const m = escolherMaestro(e.cartoes, ref.nome, e.alcance)
    return m ? { id: m.id } : { sem: `nenhum agente com a função "${nomeNoCabecalho(ref.nome)}" aberto neste espaço` }
  }
  return ref.id ? { id: ref.id } : { sem: `escolha o agente ("${nomeNoCabecalho(ref.nome)}" não bateu com nada deste espaço)` }
}

/**
 * Todos os cartões que uma referência alcança agora: da função, **todos** os Claude ou Codex vivos dela (o responsável do
 * Consultar de tarefas traz as tarefas de todos); do resto, o de `acharAgente`, ou nenhum.
 */
export function acharTodos(ref: Pick<Referencia, 'id' | 'nome'>, e: AgentesDoEspaco): string[] {
  if (ref.id !== REF_FUNCAO) {
    const r = acharAgente(ref, e)
    return 'id' in r ? [r.id] : []
  }
  return agentesDaFuncao(e.cartoes, ref.nome).map((c) => c.id)
}

/**
 * Para quem volta a entrega de um recado: `entregaPara`, ou, ausente, o coordenador do espaço. Sem coordenador,
 * ninguém: o recado sai assim mesmo, sem pendência.
 */
export const acharEntrega = (entregaPara: Referencia | undefined, e: AgentesDoEspaco): AgenteAchado =>
  acharAgente(entregaPara ?? { id: REF_COORDENADOR, nome: '' }, e)

/**
 * A linha do recado sobre a entrega (`null` = nenhuma: ela volta para quem recebe). `aberto(id)`: o nome do cartão,
 * se ele está aberto agora.
 */
export function linhaDaEntrega(entrega: AgenteAchado, alvoId: string, aberto: (id: string) => string | undefined): string | null {
  if ('id' in entrega) {
    if (entrega.id === alvoId) return null
    const nome = aberto(entrega.id)
    if (nome) return `Se for trabalho, ao terminar entregue com \`ork entregar\` (vai para "${nomeNoCabecalho(nome)}").`
  } else if (entrega.sem === SEM_COORDENADOR) return 'Se for trabalho, deixe o resultado na sua tela: este espaço não tem coordenador para receber a entrega.'
  return 'Se for trabalho, deixe o resultado na sua tela: quem deveria receber a entrega não está aberto agora.'
}

/** Só o id (`undefined` = ninguém agora). */
export const idDoAgente = (ref: Pick<Referencia, 'id' | 'nome'>, e: AgentesDoEspaco): string | undefined => {
  const r = acharAgente(ref, e)
  return 'id' in r ? r.id : undefined
}
