// Regras de segurança do fluxo de agente que o main usa em dois lugares (o motor em fluxos/index.ts e o `ork fluxo`
// em fluxos/verbos.ts). Ficam aqui, sem Electron, para ter UMA definição e prova real. Quem chama passa as fontes vivas.
import type { FluxoGravado } from '../shared/fluxos/formato'
import type { Quem } from '../shared/kanban'
import type { Sessao } from './terminais'

/** Os ids ao alcance do cartão agora (cordas e os que ele abriu); `null` = sem sessão aberta neste espaço. */
export function alcanceDaSessao(sessao: Sessao | undefined, espacoId: string, ligadosA: (eu: Sessao) => Sessao[]): Set<string> | null {
  if (!sessao || sessao.fim || sessao.espacoId !== espacoId || !sessao.processo) return null
  return new Set(ligadosA(sessao).map((x) => x.id))
}

/**
 * Quem consta como autor da tarefa criada/movida por um fluxo. Fluxo feito/editado por agente leva `textoDe: 'agente'`
 * (a ressalva de autoria no texto; quem decide é agenteDoFluxo, de fluxos/alcance), mas NÃO `id`: o fluxo não ganha poder de agente (alvo, apagar, "eu").
 */
export function autorDaTarefaDoFluxo(fluxo: Pick<FluxoGravado, 'id' | 'nome'>, cadeia: string[], deAgente: boolean): Quem & { automacao: { id: string; cadeia: string[] } } {
  return { nome: `Fluxo "${fluxo.nome}"`.slice(0, 80), ...(deAgente ? { textoDe: 'agente' as const } : {}), automacao: { id: fluxo.id, cadeia } }
}
