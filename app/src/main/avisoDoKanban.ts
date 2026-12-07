// (1.9.12, M6) A cola do aviso no `ork kanban criar|editar` (e no MCP, que passa pelo mesmo caminho). Pura, para a
// prova rodar sem Electron. A 1ª linha da resposta não muda; o aviso vem em linhas novas, cada uma com `Aviso: `.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { avisosDoTexto } from '../shared/textoDaTarefa.ts'
import type { OperacaoDoKanban } from '../shared/kanban'

/**
 * Só criar e editar avisam, e só pelos campos mexidos NESTA chamada (editar só a etiqueta não avisa; criar sem
 * descrição conta como descrição vazia). Não bloqueia: a tarefa já foi criada/editada quando isto roda.
 */
export function respostaComAvisos(resposta: string, op: OperacaoDoKanban): string {
  if (op.tipo !== 'criar' && op.tipo !== 'editar') return resposta
  const avisos = avisosDoTexto({ titulo: op.titulo, descricao: op.tipo === 'criar' ? (op.descricao ?? '') : op.descricao })
  return avisos.length ? `${resposta}\n${avisos.join('\n')}` : resposta
}
