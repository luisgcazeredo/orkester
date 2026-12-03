// O texto de uma execução para o `ork fluxo rodar` e a ferramenta `fluxo_rodar` do MCP (1.9.10, B4: a saída de cada nó).
// Puro (sem Electron): a prova roda no Node. A saída é a que a execução gravou (sem segredo: a credencial do HTTP nunca
// entra no item), cortada em `MAX_DA_SAIDA` letras.
import type { Execucao, FluxoGravado, Item } from '../../shared/fluxos/tipos'

/** Letras do primeiro item de cada saída do nó. */
export const MAX_DA_SAIDA = 200

/** Corta em `max` letras com "…", sem partir um emoji (par substituto) no meio. */
export function curto(t: string, max: number): string {
  if (t.length <= max) return t
  let fim = max - 1
  const ultima = t.charCodeAt(fim - 1)
  if (ultima >= 0xd800 && ultima <= 0xdbff) fim--
  return `${t.slice(0, fim)}…`
}

/**
 * A saída de um nó: o 1º item (`{…}`, até `MAX_DA_SAIDA` letras); com mais itens, ` +N`. Nó de várias saídas (o Se tem 2)
 * mostra só as que têm item, cada uma com o número dela (`saída 1: {…}`); uma saída só vai sem número. Nada saiu = `''`.
 */
export function saidaDoNo(saidas: readonly (readonly Item[])[]): string {
  const partes: string[] = []
  saidas.forEach((lista, i) => {
    if (!lista.length) return
    let json: string
    try {
      json = JSON.stringify(lista[0].json) ?? '{}'
    } catch {
      json = '{…}'
    }
    const mais = lista.length > 1 ? ` +${lista.length - 1}` : ''
    partes.push(`${saidas.length > 1 ? `saída ${i + 1}` : 'saída'}: ${curto(json, MAX_DA_SAIDA)}${mais}`)
  })
  return partes.join(' · ')
}

export function textoDaExecucao(ex: Execucao, f: Pick<FluxoGravado, 'nos'>): string {
  const nomeDe = (id: string): string => f.nos.find((n) => n.id === id)?.nome ?? id
  const linhas = [`Execução ${ex.id} · ${ex.resultado} · ${ex.ms} ms${ex.detalhe ? ` · ${ex.detalhe}` : ''}`]
  for (const id of ex.caminho) {
    const n = ex.nos[id]
    if (!n) continue
    const extra = [n.erro ? `erro: ${n.erro}` : '', n.recado ? `recado: ${n.recado}` : ''].filter(Boolean).join(' · ')
    linhas.push(`  ${n.estado} "${nomeDe(id)}" · ${n.itens.entrada} → ${n.itens.saidas.join('/')} itens${extra ? ` · ${curto(extra, 300)}` : ''}`)
    const saida = saidaDoNo(n.saidas)
    if (saida) linhas.push(`    ${saida}`)
  }
  return linhas.join('\n')
}
