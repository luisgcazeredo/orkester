// Puro (a prova roda no Node).
import type { NoTerminal } from '../../../shared/modelo'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { lerModeloDoClaude, modeloEfetivo } from '../../../shared/modelos.ts'

/**
 * C3 (rodada 2): qual item do menu é o modelo em uso. Escolhido no cartão (ou na linha de comando): o id igual. Nada escolhido
 * ("padrão"): a família que o processo disse ao abrir (`real`). Versão fixada que a lista
 * não tem fica de fora (o menu mostra o item extra marcado).
 */
export function idMarcadoNoMenu(no: Pick<NoTerminal, 'agente' | 'comando' | 'modelo' | 'esforco'>, real: string | undefined, ids: readonly string[]): string | undefined {
  const dito = modeloEfetivo(no.agente, no.comando, no.modelo, no.esforco).modelo
  if (dito) return ids.find((id) => id === dito)
  const familia = lerModeloDoClaude(real)?.familia
  return familia ? ids.find((id) => lerModeloDoClaude(id)?.familia === familia) : undefined
}

/**
 * L2 (revisão r2): só o cartão cujo modelo EFETIVO é apelido ("haiku", ou no padrão) ensina a versão mais nova que o processo disse.
 * Fixado num id com versão, nos campos ou por --model na linha de comando, não ensina (os outros cartões passariam a mostrar a versão errada).
 */
export function ensinaAVersao(no: Pick<NoTerminal, 'agente' | 'comando' | 'modelo' | 'esforco'>): boolean {
  const dito = modeloEfetivo(no.agente, no.comando, no.modelo, no.esforco).modelo
  return !dito || !lerModeloDoClaude(dito)?.versao
}
